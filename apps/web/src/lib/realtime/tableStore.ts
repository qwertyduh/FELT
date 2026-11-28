/**
 * Which room store the table components read. The multiplayer `useRoomStore` unless a provider
 * says otherwise (practice mode passes its local runner's store).
 */
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { useRoomStore, type RoomStore, type RoomStoreState } from './roomStore';

export const TableStoreContext = createContext<RoomStore>(useRoomStore);

export const useTableStoreApi = (): RoomStore => useContext(TableStoreContext);

export function useTableStore<T>(select: (state: RoomStoreState) => T): T {
  return useStore(useTableStoreApi(), select);
}
