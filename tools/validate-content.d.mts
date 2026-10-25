export interface ContentValidation {
  errors: string[];
  content: Record<string, unknown>;
}
export function validateContent(dir?: string, artDir?: string): ContentValidation;
