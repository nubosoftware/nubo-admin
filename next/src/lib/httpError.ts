import axios from 'axios'

/**
 * True when a request failed with an HTTP error status (403, 500, ...). The shared client raises the network dialog only
 * for requests that got no response, so pages show "Error" for these themselves.
 */
export function isHttpError(e: unknown): boolean {
  return axios.isAxiosError(e) && !!e.response
}
