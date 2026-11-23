export interface jwtPayload {
  sub: string,
  type: 'access' | 'refresh'
}