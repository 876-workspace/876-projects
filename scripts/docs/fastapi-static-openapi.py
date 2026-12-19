"""Build an OpenAPI document for a FastAPI app from its source, without importing it.

python3 scripts/docs/fastapi-static-openapi.py <app-dir> --out <file>

Reads `main.py`, the routers it includes and their `docs.py` and `schemas.py`
modules with the standard library's `ast`, so the app's dependencies need not
be installed. It records what the source states: paths, methods, operation
ids (`<tag>-<function>`, as `custom_generate_unique_id` builds them), summary,
description, parameters, request and response models, declared response
statuses and the error codes each handler raises. Anything it cannot read
from source is left out rather than guessed. Prefer `app.openapi()` where the
app can be imported.
"""

from __future__ import annotations

import ast
import json
import sys
from pathlib import Path

HTTP = {"get", "post", "put", "patch", "delete"}
STATUS = {
    "HTTP_200_OK": 200,
    "HTTP_201_CREATED": 201,
    "HTTP_202_ACCEPTED": 202,
    "HTTP_204_NO_CONTENT": 204,
    "HTTP_400_BAD_REQUEST": 400,
    "HTTP_401_UNAUTHORIZED": 401,
    "HTTP_403_FORBIDDEN": 403,
    "HTTP_404_NOT_FOUND": 404,
    "HTTP_409_CONFLICT": 409,
    "HTTP_410_GONE": 410,
    "HTTP_413_REQUEST_ENTITY_TOO_LARGE": 413,
    "HTTP_413_CONTENT_TOO_LARGE": 413,
    "HTTP_422_UNPROCESSABLE_ENTITY": 422,
    "HTTP_422_UNPROCESSABLE_CONTENT": 422,
    "HTTP_429_TOO_MANY_REQUESTS": 429,
    "HTTP_500_INTERNAL_SERVER_ERROR": 500,
    "HTTP_502_BAD_GATEWAY": 502,
    "HTTP_503_SERVICE_UNAVAILABLE": 503,
}
SCALARS = {"str": "string", "int": "integer", "float": "number", "bool": "boolean"}


def parse(path: Path) -> ast.Module:
    return ast.parse(path.read_text(), filename=str(path))


def module_path(root: Path, dotted: str) -> Path | None:
    candidate = root / Path(*dotted.split("."))
    if candidate.with_suffix(".py").exists():
        return candidate.with_suffix(".py")
    if (candidate / "__init__.py").exists():
        return candidate / "__init__.py"
    return None


def imports(tree: ast.Module) -> dict[str, tuple[str, str]]:
    """Local name -> (module, imported name)."""
    found: dict[str, tuple[str, str]] = {}
    for node in tree.body:
        if isinstance(node, ast.ImportFrom) and node.module:
            for alias in node.names:
                found[alias.asname or alias.name] = (node.module, alias.name)
    return found


def literal(node: ast.AST | None, constants: dict[str, object]) -> object:
    if node is None:
        return None
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        return constants.get(node.id)
    if isinstance(node, ast.Attribute):
        if isinstance(node.value, ast.Name) and node.value.id == "status":
            return STATUS.get(node.attr)
        return constants.get(f"{getattr(node.value, 'id', '')}.{node.attr}")
    if isinstance(node, ast.JoinedStr):
        return None
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        left, right = literal(node.left, constants), literal(node.right, constants)
        return left + right if isinstance(left, str) and isinstance(right, str) else None
    if isinstance(node, (ast.List, ast.Tuple)):
        return [literal(item, constants) for item in node.elts]
    if isinstance(node, ast.Dict):
        return {
            literal(k, constants): v for k, v in zip(node.keys, node.values) if k is not None
        }
    return None


def module_constants(tree: ast.Module, prefix: str = "") -> dict[str, object]:
    constants: dict[str, object] = {}
    for node in tree.body:
        target, value = None, None
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target, value = node.targets[0], node.value
        elif isinstance(node, ast.AnnAssign):
            target, value = node.target, node.value
        if isinstance(target, ast.Name) and value is not None:
            result = literal(value, constants)
            if isinstance(value, ast.Dict):
                result = value  # response maps are read later, node by node
            constants[f"{prefix}{target.id}"] = result
    return constants


def annotation_schema(node: ast.AST | None) -> dict[str, object]:
    if node is None:
        return {}
    if isinstance(node, ast.Constant) and node.value is None:
        return {"type": "null"}
    if isinstance(node, ast.Name):
        if node.id in SCALARS:
            return {"type": SCALARS[node.id]}
        if node.id in {"dict", "Any"}:
            return {"type": "object"}
        return {"$ref": f"#/components/schemas/{node.id}"}
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
        options = [annotation_schema(node.left), annotation_schema(node.right)]
        return {"anyOf": options}
    if isinstance(node, ast.Subscript):
        base = getattr(node.value, "id", getattr(node.value, "attr", ""))
        inner = node.slice
        if base == "Annotated" and isinstance(inner, ast.Tuple):
            return annotation_schema(inner.elts[0])
        if base == "Literal":
            values = inner.elts if isinstance(inner, ast.Tuple) else [inner]
            return {"enum": [v.value for v in values if isinstance(v, ast.Constant)]}
        if base in {"list", "List", "Sequence"}:
            return {"type": "array", "items": annotation_schema(inner)}
        if base in {"dict", "Dict"}:
            return {"type": "object"}
        if base == "Optional":
            return {"anyOf": [annotation_schema(inner), {"type": "null"}]}
        if base in {"ListObject"}:
            return {"type": "object", "x-list-of": annotation_schema(inner)}
    return {}


def model_schemas(tree: ast.Module, constants: dict[str, object]) -> dict[str, dict]:
    schemas: dict[str, dict] = {}
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        bases = {getattr(b, "id", getattr(b, "attr", "")) for b in node.bases}
        if not bases & {"BaseModel"} and not any(b in schemas for b in bases):
            continue
        properties: dict[str, dict] = {}
        required: list[str] = []
        doc = ast.get_docstring(node)
        for stmt in node.body:
            if not isinstance(stmt, ast.AnnAssign) or not isinstance(stmt.target, ast.Name):
                continue
            name = stmt.target.id
            if name == "model_config":
                continue
            schema = annotation_schema(stmt.annotation)
            has_default = stmt.value is not None
            if isinstance(stmt.value, ast.Call) and getattr(stmt.value.func, "id", "") == "Field":
                keywords = {k.arg: k.value for k in stmt.value.keywords if k.arg}
                has_default = "default" in keywords or "default_factory" in keywords or bool(stmt.value.args)
                description = literal(keywords.get("description"), constants)
                if isinstance(description, str):
                    schema["description"] = description
                for key, target in (("ge", "minimum"), ("le", "maximum"), ("min_length", "minLength"), ("max_length", "maxLength")):
                    value = literal(keywords.get(key), constants)
                    if isinstance(value, (int, float)):
                        schema[target] = value
                if "default" in keywords:
                    default = literal(keywords["default"], constants)
                    if isinstance(default, (str, int, float, bool)):
                        schema["default"] = default
            properties[name] = schema
            if not has_default:
                required.append(name)
        entry: dict[str, object] = {"type": "object", "properties": properties}
        if required:
            entry["required"] = required
        if doc:
            entry["description"] = doc
        schemas[node.name] = entry
    return schemas


def raised_codes(fn: ast.AST, helpers: dict[str, set[str]]) -> list[str]:
    codes: set[str] = set()
    for node in ast.walk(fn):
        if isinstance(node, ast.Call):
            name = getattr(node.func, "id", getattr(node.func, "attr", ""))
            if name in {"AppHTTPException", "get_error"}:
                for keyword in node.keywords:
                    if keyword.arg == "code" and isinstance(keyword.value, ast.Constant):
                        codes.add(keyword.value.value)
                for arg in node.args[:1]:
                    if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
                        codes.add(arg.value)
            elif name in helpers:
                codes |= helpers[name]
    return sorted(code for code in codes if isinstance(code, str) and "/" in code)


class App:
    def __init__(self, root: Path):
        self.root = root
        self.paths: dict[str, dict] = {}
        self.schemas: dict[str, dict] = {}
        self.sources: dict[str, str] = {}

    def router_call(self, tree: ast.Module) -> tuple[str, list[str], bool]:
        for node in tree.body:
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
                if getattr(node.value.func, "id", "") == "APIRouter":
                    keywords = {k.arg: k.value for k in node.value.keywords if k.arg}
                    prefix = literal(keywords.get("prefix"), {}) or ""
                    tags = literal(keywords.get("tags"), {}) or []
                    shown = literal(keywords.get("include_in_schema"), {})
                    return str(prefix), [t for t in tags if isinstance(t, str)], shown is not False
        return "", [], True

    def load_router(self, path: Path, prefix: str) -> None:
        tree = parse(path)
        local_prefix, tags, shown = self.router_call(tree)
        if not shown:
            return
        names = imports(tree)
        constants: dict[str, object] = module_constants(tree)
        for alias, (module, name) in names.items():
            target = module_path(self.root, module)
            if target and module.endswith(("docs", "schemas")) and name != alias:
                continue
            if target and name == alias and module.endswith(".docs"):
                pass
        # `from domains.x import docs` brings the docs module in under its name.
        for alias, (module, name) in names.items():
            target = module_path(self.root, f"{module}.{name}")
            if target and name in {"docs", "schemas"}:
                constants.update(module_constants(parse(target), f"{alias}."))
            elif module.endswith(".schemas"):
                schema_path = module_path(self.root, module)
                if schema_path:
                    sub = parse(schema_path)
                    self.schemas.update(model_schemas(sub, module_constants(sub)))
        helpers = {
            node.name: set(raised_codes(node, {}))
            for node in tree.body
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
        }
        rel = str(path.relative_to(self.root.parent.parent)) if len(self.root.parts) > 2 else str(path)
        for node in tree.body:
            if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
                pass
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            for decorator in node.decorator_list:
                if not (
                    isinstance(decorator, ast.Call)
                    and isinstance(decorator.func, ast.Attribute)
                    and decorator.func.attr in HTTP
                    and getattr(decorator.func.value, "id", "") == "router"
                ):
                    continue
                route = literal(decorator.args[0], constants) if decorator.args else ""
                keywords = {k.arg: k.value for k in decorator.keywords if k.arg}
                if literal(keywords.get("include_in_schema"), constants) is False:
                    continue
                full = f"{prefix}{local_prefix}{route}" or "/"
                tag = tags[0] if tags else "default"
                operation: dict[str, object] = {
                    "operationId": f"{tag.lower().replace(' ', '_')}-{node.name}",
                    "tags": tags,
                    "x-source": {"path": rel, "symbol": node.name, "line": node.lineno},
                }
                for key in ("summary", "description"):
                    value = literal(keywords.get(key), constants)
                    if isinstance(value, str):
                        operation[key] = value
                if "description" not in operation and ast.get_docstring(node):
                    operation["description"] = ast.get_docstring(node)
                parameters, body = [], None
                placeholders = {p.strip("{}").split(":")[0] for p in full.split("/") if p.startswith("{")}
                defaults = dict(zip([a.arg for a in node.args.args][-len(node.args.defaults):], node.args.defaults)) if node.args.defaults else {}
                for arg in node.args.args + node.args.kwonlyargs:
                    ann = arg.annotation
                    text = ast.unparse(ann) if ann is not None else ""
                    if arg.arg in placeholders:
                        parameters.append({"name": arg.arg, "in": "path", "required": True, "schema": annotation_schema(ann)})
                    elif "Query(" in text or (isinstance(ann, ast.Name) and ann.id in SCALARS):
                        parameters.append({"name": arg.arg, "in": "query", "required": arg.arg not in defaults, "schema": annotation_schema(ann)})
                    elif "Header(" in text:
                        parameters.append({"name": arg.arg.replace("_", "-"), "in": "header", "required": arg.arg not in defaults, "schema": annotation_schema(ann)})
                    elif isinstance(ann, ast.Name) and ann.id in self.schemas:
                        body = ann.id
                if parameters:
                    operation["parameters"] = parameters
                if body:
                    operation["requestBody"] = {
                        "required": True,
                        "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{body}"}}},
                    }
                code = literal(keywords.get("status_code"), constants) or 200
                responses: dict[str, object] = {}
                model = keywords.get("response_model")
                schema = annotation_schema(model) if model is not None else annotation_schema(node.returns)
                responses[str(code)] = {"description": "Successful response", **({"content": {"application/json": {"schema": schema}}} if schema else {})}
                mapping = keywords.get("responses")
                if isinstance(mapping, ast.Name):
                    mapping = constants.get(mapping.id)
                elif isinstance(mapping, ast.Attribute):
                    mapping = constants.get(f"{getattr(mapping.value, 'id', '')}.{mapping.attr}")
                if isinstance(mapping, ast.Dict):
                    for key, value in zip(mapping.keys, mapping.values):
                        status_code = literal(key, constants)
                        entry = literal(value, constants) if isinstance(value, ast.Dict) else {}
                        description = ""
                        if isinstance(value, ast.Dict):
                            for k, v in zip(value.keys, value.values):
                                if literal(k, constants) == "description":
                                    description = literal(v, constants) or ""
                        if status_code is not None:
                            responses[str(status_code)] = {"description": description or "Error", "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorEnvelope"}}}}
                operation["responses"] = responses
                codes = raised_codes(node, helpers)
                if codes:
                    operation["x-error-codes"] = codes
                if full.startswith("/v1/"):
                    operation["security"] = [{"serviceToken": []}]
                self.paths.setdefault(full, {})[decorator.func.attr] = operation

    def load_package(self, path: Path, prefix: str) -> None:
        """A router module that includes other routers (such as api/v1.py)."""
        tree = parse(path)
        local_prefix, _, shown = self.router_call(tree)
        if not shown:
            return
        names = imports(tree)
        for node in ast.walk(tree):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "include_router"
                and node.args
                and isinstance(node.args[0], ast.Name)
            ):
                module, _ = names.get(node.args[0].id, ("", ""))
                target = module_path(self.root, module)
                if target:
                    self.load(target, f"{prefix}{local_prefix}")

    def load(self, path: Path, prefix: str) -> None:
        text = path.read_text()
        if "include_router" in text:
            self.load_package(path, prefix)
        else:
            self.load_router(path, prefix)


def main() -> None:
    args = sys.argv[1:]
    if len(args) != 3 or args[1] != "--out":
        raise SystemExit("Usage: fastapi-static-openapi.py <app-dir> --out <file>")
    root = Path(args[0]).resolve()
    app = App(root)
    main_tree = parse(root / "main.py")
    names = imports(main_tree)
    title, version, description = "API", "0.0.0", ""
    for node in ast.walk(main_tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", "") == "FastAPI":
            keywords = {k.arg: k.value for k in node.keywords if k.arg}
            title = literal(keywords.get("title"), {}) or title
            version = literal(keywords.get("version"), {}) or version
            description = literal(keywords.get("description"), {}) or ""
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and node.func.attr == "include_router"
            and node.args
            and isinstance(node.args[0], ast.Name)
        ):
            module, _ = names.get(node.args[0].id, ("", ""))
            target = module_path(root, module)
            if target:
                app.load(target, "")
    responses = module_path(root, "core.responses")
    if responses:
        tree = parse(responses)
        app.schemas.update(model_schemas(tree, module_constants(tree)))
    document = {
        "openapi": "3.1.0",
        "info": {"title": title, "version": version, "description": description},
        "x-generated": "static source read by scripts/docs/fastapi-static-openapi.py; not app.openapi()",
        "paths": dict(sorted(app.paths.items())),
        "components": {
            "schemas": dict(sorted(app.schemas.items())),
            "securitySchemes": {
                "serviceToken": {"type": "apiKey", "in": "header", "name": "x-876-service-token"}
            },
        },
    }
    Path(args[2]).write_text(json.dumps(document, indent=2) + "\n")
    count = sum(len(v) for v in app.paths.values())
    print(f"{count} operations on {len(app.paths)} paths, {len(app.schemas)} schemas. Wrote {args[2]}.")


if __name__ == "__main__":
    main()
