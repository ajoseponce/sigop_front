export interface UbicacionObra {
  latitud: number;
  longitud: number;
}

function coordenadasValidas({ latitud, longitud }: UbicacionObra): boolean {
  return Number.isFinite(latitud) && Number.isFinite(longitud) && Math.abs(latitud) <= 90 && Math.abs(longitud) <= 180;
}

export function leerUbicacionObra(texto: string): UbicacionObra | null {
  const partes = texto.split(',').map((parte) => parte.trim());
  if (partes.length !== 2 || !partes.every((parte) => /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(parte))) return null;

  const [latitud, longitud] = partes.map(Number);
  const ubicacion = { latitud, longitud };
  return coordenadasValidas(ubicacion) ? ubicacion : null;
}

export function enlaceUbicacionObra(ubicacion: UbicacionObra | null | undefined): string | null {
  if (!ubicacion || !coordenadasValidas(ubicacion)) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${ubicacion.latitud},${ubicacion.longitud}`)}`;
}
