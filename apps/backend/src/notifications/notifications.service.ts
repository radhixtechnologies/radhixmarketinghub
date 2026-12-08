import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { SocketEvents } from '@radhix/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsGateway } from './notifications.gateway';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: NotificationsGateway,
  ) {}

  async createForUser(input: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    linkUrl?: string;
    metadata?: Record<string, unknown>;
  }) {
    const pref = await this.prisma.notificationPreference.findUnique({
      where: {
        userId_type: { userId: input.userId, type: input.type },
      },
    });
    if (pref && !pref.inApp) {
      return null;
    }

    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        linkUrl: input.linkUrl ?? null,
        metadata: (input.metadata as Prisma.InputJsonValue) ?? undefined,
      },
    });

    this.gateway.emitToUser(input.userId, SocketEvents.NOTIFICATION_NEW, notification);
    return notification;
  }

  async notifyRoleCodes(
    roleCodes: string[],
    input: {
      type: NotificationType;
      title: string;
      message: string;
      linkUrl?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    const users = await this.prisma.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        role: { code: { in: roleCodes } },
      },
      select: { id: true },
    });

    await Promise.all(
      users.map((u) =>
        this.createForUser({
          userId: u.id,
          ...input,
        }),
      ),
    );
  }

  async listForUser(userId: string, page = 1, limit = 20) {
    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        unreadCount,
      },
    };
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true, readAt: new Date() },
    });
    return { id, isRead: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: true };
  }

  async getPreferences(userId: string) {
    const existing = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const map = new Map(existing.map((e) => [e.type, e]));
    return Object.values(NotificationType).map((type) => {
      const pref = map.get(type);
      return {
        type,
        inApp: pref ? pref.inApp : true,
        email: pref ? pref.email : false,
      };
    });
  }

  async updatePreferences(
    userId: string,
    preferences: Array<{ type: NotificationType; inApp: boolean; email: boolean }>,
  ) {
    await Promise.all(
      preferences.map((pref) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_type: { userId, type: pref.type } },
          update: { inApp: pref.inApp, email: pref.email },
          create: { userId, type: pref.type, inApp: pref.inApp, email: pref.email },
        }),
      ),
    );
    return this.getPreferences(userId);
  }
}
