import { Injectable } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import * as crypto from 'crypto';

export interface MetaConnectionTestResult {
  connected: boolean;
  displayPhoneNumber?: string;
  verifiedName?: string;
  qualityRating?: string;
  messagingLimitTier?: string;
  wabaName?: string;
  errorMessage?: string;
}

export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
  text?: string;
  buttons?: Array<{ type: string; text: string; url?: string }>;
}

export interface NormalizedMetaTemplate {
  metaTemplateId: string;
  name: string;
  language: string;
  category: string;
  status: string;
  qualityScore?: string;
  headerType?: string;
  headerContent?: string;
  bodyText: string;
  footerText?: string;
  buttons?: Array<{ type: string; text: string; url?: string }>;
  components: MetaTemplateComponent[];
  variablesCount: number;
}

const PERMANENT_META_ERROR_CODES = new Set([
  100, 190, 131026, 131031, 131047, 131051, 132000, 132001, 132012, 132015,
]);

@Injectable()
export class MetaCloudApiService {
  private buildBaseUrl(graphApiVersion = 'v21.0'): string {
    return `https://graph.facebook.com/${graphApiVersion}`;
  }

  async testConnection(params: {
    graphApiVersion: string;
    wabaId: string;
    phoneNumberId: string;
    accessToken: string;
  }): Promise<MetaConnectionTestResult> {
    if (!params.accessToken || !params.phoneNumberId || !params.wabaId) {
      return {
        connected: false,
        errorMessage: 'Access Token, WABA ID, and Phone Number ID are required',
      };
    }

    const baseUrl = this.buildBaseUrl(params.graphApiVersion);
    const headers = { Authorization: `Bearer ${params.accessToken}` };

    try {
      const [phoneRes, wabaRes] = await Promise.all([
        axios.get<{
          id: string;
          display_phone_number?: string;
          verified_name?: string;
          quality_rating?: string;
          messaging_limit_tier?: string;
        }>(
          `${baseUrl}/${params.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier`,
          { headers, timeout: 15000 },
        ),
        axios.get<{ id: string; name?: string }>(
          `${baseUrl}/${params.wabaId}?fields=id,name`,
          { headers, timeout: 15000 },
        ),
      ]);

      return {
        connected: true,
        displayPhoneNumber: phoneRes.data.display_phone_number,
        verifiedName: phoneRes.data.verified_name,
        qualityRating: phoneRes.data.quality_rating,
        messagingLimitTier: phoneRes.data.messaging_limit_tier,
        wabaName: wabaRes.data.name,
      };
    } catch (error) {
      return {
        connected: false,
        errorMessage: this.extractMetaError(error).message,
      };
    }
  }

  async fetchTemplates(params: {
    graphApiVersion: string;
    wabaId: string;
    accessToken: string;
  }): Promise<NormalizedMetaTemplate[]> {
    const baseUrl = this.buildBaseUrl(params.graphApiVersion);
    const res = await axios.get<{
      data: Array<{
        id: string;
        name: string;
        language: string;
        category: string;
        status: string;
        quality_score?: { score?: string };
        components?: MetaTemplateComponent[];
      }>;
    }>(`${baseUrl}/${params.wabaId}/message_templates?limit=200`, {
      headers: { Authorization: `Bearer ${params.accessToken}` },
      timeout: 20000,
    });

    return (res.data.data || []).map((tpl) => {
      const components = tpl.components || [];
      const header = components.find((c) => c.type === 'HEADER');
      const body = components.find((c) => c.type === 'BODY');
      const footer = components.find((c) => c.type === 'FOOTER');
      const buttonsComp = components.find((c) => c.type === 'BUTTONS');
      const bodyText = body?.text || '';
      const matches = bodyText.match(/\{\{\d+\}\}/g) || [];

      return {
        metaTemplateId: tpl.id,
        name: tpl.name,
        language: tpl.language,
        category: tpl.category,
        status: tpl.status,
        qualityScore: tpl.quality_score?.score,
        headerType: header?.format || (header?.text ? 'TEXT' : undefined),
        headerContent: header?.text,
        bodyText,
        footerText: footer?.text,
        buttons: buttonsComp?.buttons,
        components,
        variablesCount: new Set(matches).size,
      };
    });
  }

  async sendTemplateMessage(params: {
    graphApiVersion: string;
    phoneNumberId: string;
    accessToken: string;
    toPhone: string;
    templateName: string;
    languageCode: string;
    bodyParameters?: string[];
    headerImageUrl?: string;
    headerText?: string;
  }): Promise<{ providerMessageId: string }> {
    const baseUrl = this.buildBaseUrl(params.graphApiVersion);
    const components: Array<Record<string, unknown>> = [];

    if (params.headerImageUrl) {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: params.headerImageUrl } }],
      });
    } else if (params.headerText) {
      components.push({
        type: 'header',
        parameters: [{ type: 'text', text: params.headerText }],
      });
    }

    if (params.bodyParameters && params.bodyParameters.length > 0) {
      components.push({
        type: 'body',
        parameters: params.bodyParameters.map((val) => ({
          type: 'text',
          text: val,
        })),
      });
    }

    const res = await axios.post<{
      messages?: Array<{ id: string }>;
    }>(
      `${baseUrl}/${params.phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.toPhone.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode },
          ...(components.length > 0 ? { components } : {}),
        },
      },
      {
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 20000,
      },
    );

    const providerMessageId = res.data.messages?.[0]?.id;
    if (!providerMessageId) {
      throw new Error('Meta API accepted request without returning message ID');
    }
    return { providerMessageId };
  }

  async sendTextMessage(params: {
    graphApiVersion: string;
    phoneNumberId: string;
    accessToken: string;
    toPhone: string;
    text: string;
  }): Promise<{ providerMessageId: string }> {
    const baseUrl = this.buildBaseUrl(params.graphApiVersion);
    const res = await axios.post<{ messages?: Array<{ id: string }> }>(
      `${baseUrl}/${params.phoneNumberId}/messages`,
      {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: params.toPhone.replace(/^\+/, ''),
        type: 'text',
        text: { preview_url: true, body: params.text },
      },
      {
        headers: {
          Authorization: `Bearer ${params.accessToken}`,
          'Content-Type': 'application/json',
        },
        timeout: 20000,
      },
    );

    const providerMessageId = res.data.messages?.[0]?.id;
    if (!providerMessageId) {
      throw new Error('Meta API did not return a message ID');
    }
    return { providerMessageId };
  }

  verifyWebhookSignature(
    rawBody: Buffer | undefined,
    signatureHeader: string | undefined,
    appSecret: string,
  ): boolean {
    if (!rawBody || !signatureHeader || !appSecret) return false;
    const expected = `sha256=${crypto
      .createHmac('sha256', appSecret)
      .update(rawBody)
      .digest('hex')}`;
    const a = Buffer.from(signatureHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  extractMetaError(error: unknown): {
    code?: number;
    message: string;
    isPermanent: boolean;
  } {
    if (axios.isAxiosError(error)) {
      const axiosErr = error as AxiosError<{
        error?: { message?: string; code?: number; error_data?: { details?: string } };
      }>;
      const metaErr = axiosErr.response?.data?.error;
      const code = metaErr?.code;
      const details = metaErr?.error_data?.details;
      const msg = metaErr?.message
        ? `${metaErr.message}${details ? ` (${details})` : ''}`
        : axiosErr.message;
      const httpStatus = axiosErr.response?.status;
      const isPermanent =
        (code !== undefined && PERMANENT_META_ERROR_CODES.has(code)) ||
        (httpStatus !== undefined && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429);
      return { code, message: msg, isPermanent };
    }
    return {
      message: error instanceof Error ? error.message : 'Unknown Meta Cloud API error',
      isPermanent: false,
    };
  }
}
