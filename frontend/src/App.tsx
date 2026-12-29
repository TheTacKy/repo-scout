import Search from './pages/Search'

// Older links point to /search, which the server also answers with this page.
if (window.location.pathname === '/search') window.history.replaceState(null, '', '/')

export default Search
