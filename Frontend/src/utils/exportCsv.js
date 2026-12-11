export function exportCsv(filename, rows, columns) {
  const headers = columns.map((c) => c.label).join(',')
  const body = rows
    .map((row) =>
      columns
        .map((col) => {
          const val = col.getValue(row)
          const str = val == null ? '' : String(val)
          const escaped = str.includes(',') || str.includes('"') || str.includes('\n')
            ? `"${str.replace(/"/g, '""')}"`
            : str
          return escaped
        })
        .join(','),
    )
    .join('\n')

  const blob = new Blob([`${headers}\n${body}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}