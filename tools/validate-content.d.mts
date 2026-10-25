export interface ContentValidation {
  errors: string[];
  content: Record<string, unknown>;
}
export function validateContent(dir?: string, artDir?: string): ContentValidation;
export function recipeFiles(
  zone: { slots: readonly { id: string; passes?: readonly string[] }[] },
  recipe: { parts: Readonly<Record<string, string | undefined>> },
): { slot: string; pass: string | null; assetId: string }[];
