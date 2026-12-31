export type Translate = (key: string, fallback?: string) => string;

export function getSystemAlertTitle(alertType: string | undefined, fallback: string, t: Translate): string {
  if (!alertType) return fallback;
  return t(`systemAlert.title.${alertType}`, fallback);
}
