# Vendored OTLP protocol buffers

Unmodified copies from
[open-telemetry/opentelemetry-proto](https://github.com/open-telemetry/opentelemetry-proto),
tag `v1.11.1`, for the logs and traces signals consumed by the runtime
telemetry receiver.

Purpose: machine-checked interop oracle for the dependency-free protobuf
reader in `../runtime.otlp.protobuf.ts`. The interop test decodes the same
golden payloads through these definitions (via `protobufjs`, a dev-only
dependency) and asserts the hand reader agrees on every consumed field.
Runtime code never loads these files.

License: Apache-2.0, per the headers inside each file.
