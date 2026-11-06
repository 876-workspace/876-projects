import { tradeoffsSchema } from '@876/projects/exhibits'
export default function Tradeoffs({ data }: { data: unknown }) {
  const { criteria, options } = tradeoffsSchema.parse(data)
  return (
    <table>
      <thead>
        <tr>
          <th>Option</th>
          {criteria.map((c) => (
            <th key={c.id}>{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {options.map((option, i) => (
          <tr key={i}>
            <th scope="row">{option.label}</th>
            {criteria.map((c) => {
              const rating = option.ratings.find((r) => r.criterion === c.id)
              return (
                <td key={c.id}>
                  <strong>
                    <span aria-hidden="true">
                      {rating?.rating === 'strong'
                        ? '●●●'
                        : rating?.rating === 'ok'
                          ? '●●○'
                          : '●○○'}{' '}
                    </span>
                    {rating?.rating}
                  </strong>
                  {rating?.note && <> — {rating.note}</>}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
