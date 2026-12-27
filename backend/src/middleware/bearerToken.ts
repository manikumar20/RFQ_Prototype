const BEARER_PREFIX = "Bearer ";

export const extractBearerToken = (
  authorization?: string,
): string | undefined => {
  if (!authorization?.startsWith(BEARER_PREFIX)) {
    return undefined;
  }

  return authorization.slice(BEARER_PREFIX.length);
};
