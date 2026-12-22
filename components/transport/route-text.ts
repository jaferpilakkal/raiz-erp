/** "Baniyas, Bus 1", as a route is named beside a child; the second trip says so. */
export const routeText = (r: { name: string; busNumber: string; trip: number }) =>
  `${r.name}, ${r.busNumber}${r.trip === 2 ? ", second trip" : ""}`;
