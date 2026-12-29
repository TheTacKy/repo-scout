import type { ReactNode } from 'react'

const icon = (paths: ReactNode) => <svg className="icon" viewBox="0 0 20 20" aria-hidden="true">{paths}</svg>

export const ArrowIcon = () => icon(<path d="M4 10h12M11 5l5 5-5 5" />)
export const CloseIcon = () => icon(<path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />)
export const ChevronIcon = () => icon(<path d="m5 8 5 5 5-5" />)
export const StarIcon = () => icon(<path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7z" />)
