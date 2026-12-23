/* Celular con país: lista de países, y cómo se junta y se lee "+52 5512345678". */
export type Country = { iso: string; flag: string; name: string; dial: string; placeholder: string; digits: [number, number] };

/** Primero México y los países que más visitan Tulum; luego el resto de América y Europa. */
export const COUNTRIES: Country[] = [
  { iso: "MX", flag: "🇲🇽", name: "México", dial: "52", placeholder: "55 0000 0000", digits: [10, 10] },
  { iso: "US", flag: "🇺🇸", name: "Estados Unidos", dial: "1", placeholder: "201 555 0123", digits: [10, 10] },
  { iso: "CA", flag: "🇨🇦", name: "Canadá", dial: "1", placeholder: "416 555 0123", digits: [10, 10] },
  { iso: "AR", flag: "🇦🇷", name: "Argentina", dial: "54", placeholder: "9 11 2345 6789", digits: [10, 11] },
  { iso: "CO", flag: "🇨🇴", name: "Colombia", dial: "57", placeholder: "300 123 4567", digits: [10, 10] },
  { iso: "ES", flag: "🇪🇸", name: "España", dial: "34", placeholder: "612 34 56 78", digits: [9, 9] },
  { iso: "FR", flag: "🇫🇷", name: "Francia", dial: "33", placeholder: "6 12 34 56 78", digits: [9, 9] },
  { iso: "IT", flag: "🇮🇹", name: "Italia", dial: "39", placeholder: "312 345 6789", digits: [9, 10] },
  { iso: "DE", flag: "🇩🇪", name: "Alemania", dial: "49", placeholder: "1512 3456789", digits: [10, 11] },
  { iso: "GB", flag: "🇬🇧", name: "Reino Unido", dial: "44", placeholder: "7400 123456", digits: [10, 10] },
  { iso: "BR", flag: "🇧🇷", name: "Brasil", dial: "55", placeholder: "11 91234 5678", digits: [10, 11] },
  { iso: "CL", flag: "🇨🇱", name: "Chile", dial: "56", placeholder: "9 1234 5678", digits: [9, 9] },
  { iso: "PE", flag: "🇵🇪", name: "Perú", dial: "51", placeholder: "912 345 678", digits: [9, 9] },
  { iso: "VE", flag: "🇻🇪", name: "Venezuela", dial: "58", placeholder: "412 123 4567", digits: [10, 10] },
  { iso: "GT", flag: "🇬🇹", name: "Guatemala", dial: "502", placeholder: "5123 4567", digits: [8, 8] },
  { iso: "CR", flag: "🇨🇷", name: "Costa Rica", dial: "506", placeholder: "8312 3456", digits: [8, 8] },
  { iso: "CU", flag: "🇨🇺", name: "Cuba", dial: "53", placeholder: "5 123 4567", digits: [8, 8] },
  { iso: "EC", flag: "🇪🇨", name: "Ecuador", dial: "593", placeholder: "99 123 4567", digits: [9, 9] },
  { iso: "UY", flag: "🇺🇾", name: "Uruguay", dial: "598", placeholder: "94 231 234", digits: [8, 8] },
  { iso: "NL", flag: "🇳🇱", name: "Países Bajos", dial: "31", placeholder: "6 12345678", digits: [9, 9] },
  { iso: "CH", flag: "🇨🇭", name: "Suiza", dial: "41", placeholder: "78 123 45 67", digits: [9, 9] },
  { iso: "PT", flag: "🇵🇹", name: "Portugal", dial: "351", placeholder: "912 345 678", digits: [9, 9] },
  { iso: "IL", flag: "🇮🇱", name: "Israel", dial: "972", placeholder: "50 234 5678", digits: [9, 9] },
];
export const OTHER: Country = { iso: "XX", flag: "🌐", name: "Otro país", dial: "", placeholder: "+ código y número", digits: [8, 15] };

/** Lee "+52 5512345678" (o un número viejo sin código, que se toma como de México). */
export function splitPhone(value: string): { country: Country; national: string } {
  const v = (value ?? "").trim();
  if (!v.startsWith("+")) return { country: COUNTRIES[0], national: v.replace(/\D/g, "") };
  const [code, ...rest] = v.slice(1).split(" ");
  const iso = rest.length > 1 ? rest.shift() : undefined; // "+1 CA 4165550123": distingue países con el mismo código
  const c = COUNTRIES.find((x) => x.dial === code && (!iso || x.iso === iso)) ?? COUNTRIES.find((x) => x.dial === code);
  return c ? { country: c, national: rest.join("").replace(/\D/g, "") } : { country: OTHER, national: v.replace(/[^\d+]/g, "") };
}
export function joinPhone(country: Country, national: string) {
  let n = national.replace(/\D/g, "");
  // Si pegó el número con el código del país adelante (52 55…), se lo quita
  if (country.dial && n.startsWith(country.dial) && n.length > country.digits[1]) n = n.slice(country.dial.length);
  if (country.iso === "XX") return `+${n}`;
  const shared = COUNTRIES.filter((x) => x.dial === country.dial).length > 1;
  return shared && country !== COUNTRIES.find((x) => x.dial === country.dial) ? `+${country.dial} ${country.iso} ${n}` : `+${country.dial} ${n}`;
}
/** El número tiene los dígitos que corresponden a su país. */
export function phoneComplete(value: string) {
  const { country, national } = splitPhone(value);
  const n = national.replace(/\D/g, "").length;
  return n >= country.digits[0] && n <= country.digits[1];
}
