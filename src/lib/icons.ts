/** Returns SVG markup from <template id="i-{name}"> elements rendered by IconTemplates.astro. */
export function icon(name: string): string {
  const t = document.getElementById(`i-${name}`) as HTMLTemplateElement | null;
  return t ? t.innerHTML : '';
}
