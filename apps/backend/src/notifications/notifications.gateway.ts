import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ACCESS_COOKIE_NAME } from '../common/guards';

@WebSocketGateway({
  cors: {
    origin: (process.env.APP_URL || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim()),
    credentials: true,
  },
})
export class NotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = this.extractCookieToken(client.handshake.headers.cookie);
      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<{ sub: string }>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret',
      });

      client.data.userId = payload.sub;
      await client.join(`user:${payload.sub}`);
      await client.join('org:radhix');
      this.logger.debug(`Socket connected for user ${payload.sub}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    if (client.data?.userId) {
      this.logger.debug(`Socket disconnected for user ${client.data.userId}`);
    }
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    if (this.server) {
      this.server.to(`user:${userId}`).emit(event, payload);
    }
  }

  emitToOrg(event: string, payload: unknown): void {
    if (this.server) {
      this.server.to('org:radhix').emit(event, payload);
    }
  }

  private extractCookieToken(cookieHeader?: string): string | null {
    if (!cookieHeader) return null;
    const cookies = cookieHeader.split(';');
    for (const part of cookies) {
      const [key, ...rest] = part.trim().split('=');
      if (key === ACCESS_COOKIE_NAME) {
        return decodeURIComponent(rest.join('='));
      }
    }
    return null;
  }
}
