import { v2 as cloudinary } from 'cloudinary';

function getCloudinaryCredentials() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || '';
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || '';
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || '';
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  return Boolean(cloudName && apiKey && apiSecret) || Boolean(process.env.CLOUDINARY_URL?.trim());
}

export function isAllowedCloudinaryUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export function toPdfFriendlyCloudinaryUrl(rawUrl: string): string {
  if (!isAllowedCloudinaryUrl(rawUrl)) return rawUrl;
  // Convert webp or generic delivery URLs to PNG so PDFKit embeds them reliably
  if (rawUrl.includes('/image/upload/') && !rawUrl.includes('/image/upload/f_png')) {
    return rawUrl.replace('/image/upload/', '/image/upload/f_png,q_auto/');
  }
  return rawUrl;
}

export async function uploadImageToCloudinary(
  dataUrl: string,
  folderType: 'assets' | 'expenses' = 'assets',
): Promise<{ url: string; publicId: string; provider: 'cloudinary' | 'inline' }> {
  if (!isCloudinaryConfigured()) {
    return { url: dataUrl, publicId: '', provider: 'inline' };
  }

  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  if (cloudName && apiKey && apiSecret) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
  } else {
    cloudinary.config({ secure: true });
  }

  const folder = folderType === 'expenses' ? 'av-quotations/expenses' : 'av-quotations/assets';
  const result = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: 'image',
    overwrite: false,
    unique_filename: true,
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    provider: 'cloudinary',
  };
}
