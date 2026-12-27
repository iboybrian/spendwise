// Public identifier of the "Web" OAuth client, the same one set in Supabase > Auth > Google.
// Android uses it too: Google checks the app itself by package name and signing key.
export const GOOGLE_WEB_CLIENT_ID = '986410389321-s8rqoa66ectnu8o1mc9qnot0acdes1gl.apps.googleusercontent.com'

export interface GoogleButtonProps {
  /** `nonce` is the raw value to verify the token with, when one was used. */
  onToken: (idToken: string, nonce?: string) => Promise<void>
  onError: (message: string) => void
}
