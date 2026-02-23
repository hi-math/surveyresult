const LOGIN_KEY = "survey_admin_logged_in";

export function setLoggedIn(value: boolean): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(LOGIN_KEY, value ? "1" : "0");
}

export function isLoggedIn(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(LOGIN_KEY) === "1";
}

export function getExpectedPassword(): string {
  return process.env.NEXT_PUBLIC_LOGIN_PASSWORD ?? "";
}

export function checkPassword(input: string): boolean {
  const expected = getExpectedPassword();
  if (!expected) return false;
  return input === expected;
}
