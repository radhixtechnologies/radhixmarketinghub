import { useEffect } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { SocketEvents } from '@radhix/shared-types';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';

let sharedSocket: Socket | null = null;

export function useSocketSync() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) {
      if (sharedSocket) {
        sharedSocket.disconnect();
        sharedSocket = null;
      }
      return;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const socket = io(socketUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    sharedSocket = socket;

    socket.on(SocketEvents.NOTIFICATION_NEW, (payload: { title?: string; message?: string }) => {
      if (payload?.title) {
        toast.info(payload.title, { description: payload.message });
      }
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });

    socket.on(SocketEvents.WHATSAPP_MESSAGE_NEW, () => {
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-conversations'] });
      void queryClient.invalidateQueries({ queryKey: ['whatsapp-messages'] });
    });

    socket.on(SocketEvents.CAMPAIGN_PROGRESS, () => {
      void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    });

    return () => {
      socket.disconnect();
      if (sharedSocket === socket) {
        sharedSocket = null;
      }
    };
  }, [user, queryClient]);
}
