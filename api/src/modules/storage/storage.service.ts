import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { Client } from 'minio';

@Injectable()
export class StorageService {
  private readonly bucketName: string;
  private client?: Client;

  constructor(private readonly config: ConfigService) {
    this.bucketName = this.config.get<string>('MINIO_BUCKET_NAME') ?? 'pakawit-media';
  }

  async uploadFile(file: Express.Multer.File): Promise<string> {
    const client = this.getClient();
    const objectName = `maintenance/${randomUUID()}${this.getFileExtension(file.mimetype)}`;

    await client.putObject(this.bucketName, objectName, file.buffer, file.size, {
      'Content-Type': file.mimetype,
    });

    const publicEndpoint =
      this.config.get<string>('MINIO_PUBLIC_ENDPOINT') ??
      this.config.get<string>('MINIO_ENDPOINT') ??
      'localhost';
    const port = Number(
      this.config.get<string>('MINIO_PUBLIC_PORT') ??
        this.config.get<string>('MINIO_PORT') ??
        9000,
    );
    const protocol = this.config.get<string>('MINIO_USE_SSL') === 'true' ? 'https' : 'http';

    return `${protocol}://${publicEndpoint}:${port}/${this.bucketName}/${objectName}`;
  }

  private getClient(): Client {
    if (this.client) {
      return this.client;
    }

    const accessKey =
      this.config.get<string>('MINIO_ACCESS_KEY') ?? this.config.get<string>('MINIO_ROOT_USER');
    const secretKey =
      this.config.get<string>('MINIO_SECRET_KEY') ?? this.config.get<string>('MINIO_ROOT_PASSWORD');

    if (!accessKey || !secretKey) {
      throw new ServiceUnavailableException(
        'MINIO_ACCESS_KEY and MINIO_SECRET_KEY must be configured to upload files',
      );
    }

    const port = Number(this.config.get<string>('MINIO_PORT') ?? 9000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new ServiceUnavailableException('MINIO_PORT must be a valid TCP port');
    }

    this.client = new Client({
      endPoint: this.config.get<string>('MINIO_ENDPOINT') ?? 'localhost',
      port,
      useSSL: this.config.get<string>('MINIO_USE_SSL') === 'true',
      accessKey,
      secretKey,
    });

    return this.client;
  }

  private getFileExtension(mimetype: string): string {
    switch (mimetype.toLowerCase()) {
      case 'image/jpeg':
        return '.jpg';
      case 'image/png':
        return '.png';
      case 'image/webp':
        return '.webp';
      case 'image/gif':
        return '.gif';
      default:
        throw new ServiceUnavailableException('Unsupported image type');
    }
  }
}
