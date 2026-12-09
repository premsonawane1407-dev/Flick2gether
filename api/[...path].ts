import { handleRoomApiRequest, setRoomApiEnvironment, type RoomApiRequest, type RoomApiResponse } from '../server/roomApi';

type ServerEnvironment = typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
};

export default async function handler(request: RoomApiRequest, response: RoomApiResponse) {
  const environment = (globalThis as ServerEnvironment).process?.env || {};
  setRoomApiEnvironment(environment);
  await handleRoomApiRequest(request, response);
}
