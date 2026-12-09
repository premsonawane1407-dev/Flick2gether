import { handleRoomApiWebRequest, setRoomApiEnvironment } from '../server/roomApi.js';

type ServerEnvironment = typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
};

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      const environment = (globalThis as ServerEnvironment).process?.env || {};
      setRoomApiEnvironment(environment);
      return await handleRoomApiWebRequest(request);
    } catch (error) {
      console.error('[flick2gether-room-api] Request failed', error);
      return Response.json(
        { message: 'The room service could not complete this request. Check the Vercel function logs for details.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  },
};
