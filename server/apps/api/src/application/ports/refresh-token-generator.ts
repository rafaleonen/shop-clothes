export interface RefreshTokenGenerated {
  token: string;
  hash: string;
}
export interface RefreshTokenGenerator {
  generate(): RefreshTokenGenerated;
  hash(token: string): string;
}
