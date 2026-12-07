/** Both creation and editing use the same route names and exact transitions. */
export const connectorRoutes = Object.freeze([
  { value: 'orthogonal', label: 'Right-angle' },
  { value: 'straight', label: 'Straight' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'curved', label: 'Curved' },
]);
export function connectorRouteValue(connector) {
  return connector.route === 'orthogonal' && connector.cornerRadius > 0 ? 'rounded' : connector.route;
}
export function connectorRouteOptions(value, cornerRadius = 16) {
  if (!connectorRoutes.some(route => route.value === value)) throw new Error('Choose a supported connector route.');
  return { route: value === 'rounded' ? 'orthogonal' : value,
    ...(['orthogonal', 'rounded'].includes(value) ? { cornerRadius: value === 'rounded' ? cornerRadius > 0 ? cornerRadius : 16 : 0 } : {}) };
}
export function populateConnectorRoutes(select) {
  for (const route of connectorRoutes) {
    const option = select.ownerDocument.createElement('option');
    option.value = route.value; option.textContent = route.label; select.append(option);
  }
}
