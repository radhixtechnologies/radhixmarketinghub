import { describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AutomationTrigger, ChannelType } from '@prisma/client';
import { AutomationService } from '../src/automation/automation.service';
import { CryptoService } from '../src/common/crypto.service';
import { TeamService } from '../src/team/team.service';

describe('Phase 6 Automation Engine & Team Management', () => {
  const cryptoService = new CryptoService(new ConfigService({}));

  it('prevents duplicate rule executions and stops automation loops beyond depth 1', async () => {
    const createExecutionMock = vi.fn().mockResolvedValue({});
    const createTaskMock = vi.fn().mockResolvedValue({});

    const mockPrisma = {
      automationRule: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'rule-1',
            trigger: AutomationTrigger.NEW_CONTACT,
            isEnabled: true,
            conditions: {},
            actions: [{ type: 'CREATE_FOLLOW_UP_TASK', title: 'Call Lead', dueOffsetHours: 24 }],
          },
        ]),
      },
      contact: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'c1',
          firstName: 'Neha',
          assignedToId: 'u1',
          normalizedPhone: '+919876543210',
          normalizedEmail: 'neha@example.com',
          leadStatus: 'NEW',
          tags: [],
          consents: [],
        }),
      },
      automationExecution: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'already-ran' }),
        create: createExecutionMock,
      },
      systemSetting: { findUnique: vi.fn().mockResolvedValue({ enableLiveDispatch: false }) },
      followUpTask: { create: createTaskMock },
    };

    const automation = new AutomationService(
      mockPrisma as never,
      cryptoService,
      { checkContactEligibility: vi.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { log: vi.fn() } as never,
    );

    // First run executes
    await automation.evaluateTrigger({
      trigger: AutomationTrigger.NEW_CONTACT,
      contactId: 'c1',
      eventKey: 'evt-1',
    });
    expect(createTaskMock).toHaveBeenCalledTimes(1);
    expect(createExecutionMock).toHaveBeenCalledTimes(1);

    // Duplicate eventKey is deduplicated
    await automation.evaluateTrigger({
      trigger: AutomationTrigger.NEW_CONTACT,
      contactId: 'c1',
      eventKey: 'evt-1',
    });
    expect(createTaskMock).toHaveBeenCalledTimes(1);

    // Depth > 1 loop guard skips immediately without querying rules
    await automation.evaluateTrigger({
      trigger: AutomationTrigger.NEW_CONTACT,
      contactId: 'c1',
      eventKey: 'evt-loop',
      depth: 2,
    });
    expect(mockPrisma.automationRule.findMany).toHaveBeenCalledTimes(2);
  });

  it('blocks promotional automation messages when contact lacks channel consent', async () => {
    const mockPrisma = {
      automationRule: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'rule-email',
            trigger: AutomationTrigger.NEW_CONTACT,
            isEnabled: true,
            conditions: {},
            actions: [{ type: 'SEND_ELIGIBLE_EMAIL', emailTemplateId: 'tpl-1' }],
          },
        ]),
      },
      contact: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'c2',
          firstName: 'Unconsented',
          tags: [],
          consents: [],
        }),
      },
      automationExecution: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
      },
      systemSetting: { findUnique: vi.fn().mockResolvedValue({ enableLiveDispatch: true }) },
    };

    const sesSendSpy = vi.fn();
    const automation = new AutomationService(
      mockPrisma as never,
      cryptoService,
      {
        checkContactEligibility: vi.fn().mockResolvedValue({
          eligible: false,
          reason: 'MISSING_CHANNEL_CONSENT',
        }),
      } as never,
      {} as never,
      {} as never,
      { sendEmail: sesSendSpy } as never,
      {} as never,
      {} as never,
      { log: vi.fn() } as never,
    );

    await automation.evaluateTrigger({
      trigger: AutomationTrigger.NEW_CONTACT,
      contactId: 'c2',
      eventKey: 'evt-consent',
    });
    expect(sesSendSpy).not.toHaveBeenCalled();
    expect(mockPrisma.automationExecution.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actionResults: [
            {
              action: 'SEND_ELIGIBLE_EMAIL',
              status: 'BLOCKED',
              detail: 'MISSING_CHANNEL_CONSENT',
            },
          ],
        }),
      }),
    );
  });

  it('revokes sessions on employee deactivation and prevents self-deactivation', async () => {
    const userUpdateMock = vi.fn().mockResolvedValue({});
    const sessionRevokeMock = vi.fn().mockResolvedValue({});

    const mockPrisma = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'u-emp',
          email: 'exec@radhix.com',
          deletedAt: null,
        }),
      },
      $transaction: vi.fn(async (cb) =>
        cb({
          user: { update: userUpdateMock },
          userSession: { updateMany: sessionRevokeMock },
        }),
      ),
    };

    const team = new TeamService(mockPrisma as never, { log: vi.fn() } as never);

    await expect(
      team.setActiveStatus('u-admin', false, { id: 'u-admin' } as never),
    ).rejects.toThrow(BadRequestException);

    await team.setActiveStatus('u-emp', false, { id: 'u-admin' } as never);
    expect(userUpdateMock).toHaveBeenCalledWith({
      where: { id: 'u-emp' },
      data: { isActive: false },
    });
    expect(sessionRevokeMock).toHaveBeenCalled();
  });
});
