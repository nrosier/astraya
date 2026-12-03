/**
 * @module RouteErrorBoundary.messages
 * @purpose English/Dutch i18n strings for the route error boundary's recovery screen (#2112).
 * @conventions Co-located i18n file exporting `{ en, nl }`, consumed by RouteErrorBoundary.tsx via `useMessages(routeErrorBoundaryMessages)`; `nl` is typed as `typeof en`. "Naar Personen" matches the shared People label.
 * @exports routeErrorBoundaryMessages
 */
const en = {
  heading: 'This page could not be shown',
  explanation:
    'Something on this page failed. Your saved data is safe. Reload the page or open another page from the menu.',
  reload: 'Reload page',
  toPeople: 'Go to People',
};

const nl: typeof en = {
  heading: 'Deze pagina kon niet worden getoond',
  explanation:
    'Er ging iets mis op deze pagina. Je opgeslagen gegevens zijn veilig. Laad de pagina opnieuw of open een andere pagina via het menu.',
  reload: 'Pagina opnieuw laden',
  toPeople: 'Naar Personen',
};

export const routeErrorBoundaryMessages = { en, nl };
