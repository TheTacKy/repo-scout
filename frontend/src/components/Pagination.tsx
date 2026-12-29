interface Props { page: number; pages: number; onChange: (page: number) => void }

export default function Pagination({ page, pages, onChange }: Props) {
  if (pages <= 1) return null
  return (
    <nav className="pagination" aria-label="Result pages">
      <button disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
      <div className="page-numbers">
        {Array.from({ length: pages }, (_, i) => i + 1).map(number => <button key={number} aria-label={`Page ${number}`} aria-current={number === page ? 'page' : undefined} onClick={() => onChange(number)}>{number}</button>)}
      </div>
      <button disabled={page === pages} onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  )
}
