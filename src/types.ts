export type Site = {
  NAME: string
  DESCRIPTION: string
  EMAIL: string
  /** Bare handle, used for twitter:site and twitter:creator. */
  TWITTER: string
}

export type Socials = Array<{
  NAME: string
  HREF: string
}>
