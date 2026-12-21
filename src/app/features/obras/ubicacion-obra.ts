export interface UbicacionObra {
  latitud: number;
  longitud: number;
}

export function enlaceUbicacionObra(ubicacion: UbicacionObra | null | undefined): string | null {
  if (!ubicacion) return null;
  const { latitud, longitud } = ubicacion;
  if (!Number.isFinite(latitud) || !Number.isFinite(longitud) || Math.abs(latitud) > 90 || Math.abs(longitud) > 180) {
    return null;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitud},${longitud}`)}`;
}
