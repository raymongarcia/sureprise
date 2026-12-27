// All amounts are whole centavos. Never do arithmetic on peso decimals.
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

export function formatPeso(centavos: number): string {
  return peso.format(centavos / 100);
}
