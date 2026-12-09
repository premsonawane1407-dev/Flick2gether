import { handleRoomApiWebRequest, setRoomApiEnvironment } from '../server/roomApi';

type ServerEnvironment = typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
};

export default {
  async fetch(request: Request): Promise<Response> {
    const environment = (globalThis as ServerEnvironment).process?.env || {};
    setRoomApiEnvironment(environment);
    return handleRoomApiWebRequest(request);
  },
};
