const deliveryOutcome = {
  rules: {
    'run-outcome': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          outcome:
            'Run status indicates finality, not success. Use isTerminalRun() or isSuccessfulRun().',
        },
      },
      create(context) {
        return {
          BinaryExpression(node) {
            if (!['===', '!==', '==', '!='].includes(node.operator)) return
            const member =
              node.left.type === 'MemberExpression' ? node.left : node.right
            const literal = member === node.left ? node.right : node.left
            if (
              member.type !== 'MemberExpression' ||
              member.property.name !== 'status' ||
              literal.value !== 'completed'
            )
              return
            const object = member.object
            if (
              (object.type === 'Identifier' && /run$/i.test(object.name)) ||
              (object.type === 'MemberExpression' &&
                object.property.name === 'run')
            )
              context.report({ node, messageId: 'outcome' })
          },
        }
      },
    },
  },
}
export default deliveryOutcome
