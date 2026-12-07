export const SYSTEM_VIEW_ROUTES = [
  '/',
  '/profile',
  '/relevant-schemes',
  '/eligible-schemes',
  '/documents',
  '/guidance',
]

export const supportsSystemView = (pathname) => SYSTEM_VIEW_ROUTES.includes(pathname)
