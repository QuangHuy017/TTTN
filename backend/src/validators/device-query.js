import mongoose from 'mongoose';
import { DEVICE_STATUSES } from '../constants/domain.js';

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const specificationAliases = {
  cpu: ['CPU', 'cpu', 'processor', 'Loại CPU', 'Bộ xử lý'],
  ram: ['RAM', 'ram', 'Dung lượng RAM', 'Bộ nhớ RAM'],
  ssd: ['SSD', 'ssd', 'storage', 'HDD', 'hdd', 'Ổ cứng'],
  resolution: ['resolution', 'Resolution', 'Độ phân giải', 'Độ phân giải màn hình'],
};
const resolutionPatterns = {
  fullhd: String.raw`\b(?:full\s*hd|fhd|1080p|1920\s*[x×]\s*1080)\b`,
  '4k': String.raw`\b(?:4k|uhd|2160p|3840\s*[x×]\s*2160|4096\s*[x×]\s*2160)\b`,
};

function specificationPattern(field, value) {
  const compact = value.toLowerCase().replace(/\s/g, '');
  if (field === 'resolution' && Object.hasOwn(resolutionPatterns, compact)) {
    return resolutionPatterns[compact];
  }
  const capacity = /^(\d+)(gb|tb)$/.exec(compact);
  if (capacity && ['ram', 'ssd'].includes(field)) {
    const [, amount, unit] = capacity;
    // The first capacity is installed. Later capacities may describe modules or upgrade limits.
    return String.raw`^(?:(?!\b\d+\s*(?:gb|tb)\b)[\s\S])*?\b${amount}\s*${unit}\b`;
  }
  return escapeRegex(value);
}

const sorts = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { rentalPricePerDay: 1, _id: 1 },
  price_desc: { rentalPricePerDay: -1, _id: 1 },
  name_asc: { name: 1, _id: 1 },
};

export function parseDeviceQuery(query) {
  const allowed = new Set(['q', 'category', 'categoryName', 'configuration', 'minPrice', 'maxPrice', 'page', 'limit', 'sort', 'status']);
  for (const [key, value] of Object.entries(query)) {
    if (!allowed.has(key) && !/^spec\.[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) invalid(`Unsupported filter: ${key}`);
    if (typeof value !== 'string' || !value.trim() || value.length > 200) invalid(`Invalid value: ${key}`);
  }
  function integer(key, fallback, min, max) {
    if (query[key] === undefined) return fallback;
    if (!/^\d+$/.test(query[key])) invalid(`${key} must be an integer`);
    const value = Number(query[key]);
    if (!Number.isSafeInteger(value) || value < min || value > max) invalid(`${key} is out of range`);
    return value;
  }
  const page = integer('page', 1, 1, 100000);
  const limit = integer('limit', 12, 1, 100);
  const minPrice = integer('minPrice', undefined, 0, Number.MAX_SAFE_INTEGER);
  const maxPrice = integer('maxPrice', undefined, 0, Number.MAX_SAFE_INTEGER);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) invalid('minPrice must not exceed maxPrice');
  if (query.category && !mongoose.isObjectIdOrHexString(query.category)) invalid('Invalid category ID');
  const sort = query.sort || 'newest';
  if (!Object.hasOwn(sorts, sort)) invalid('Invalid sort');
  const filter = {};
  if (query.status) {
    if (!DEVICE_STATUSES.includes(query.status)) invalid('Invalid status');
    filter.status = query.status;
  }
  if (query.q) {
    const regex = { $regex: escapeRegex(query.q.trim()), $options: 'i' };
    filter.$or = [{ name: regex }, { assetCode: regex }];
  }
  if (query.category) filter.category = query.category;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.rentalPricePerDay = {};
    if (minPrice !== undefined) filter.rentalPricePerDay.$gte = minPrice;
    if (maxPrice !== undefined) filter.rentalPricePerDay.$lte = maxPrice;
  }
  for (const [key, value] of Object.entries(query)) {
    if (!key.startsWith('spec.')) continue;
    const name = key.slice(5);
    const field = name.toLowerCase();
    const aliases = Object.hasOwn(specificationAliases, field) ? specificationAliases[field] : [name];
    const regex = { $regex: specificationPattern(field, value.trim()), $options: 'i' };
    if (aliases.length === 1) {
      filter['specifications.' + name] = regex;
    } else {
      (filter.$and ??= []).push({ $or: aliases.map(alias => ({ ['specifications.' + alias]: regex })) });
    }
  }
  if (query.configuration) {
    filter.$expr = { $anyElementTrue: [{ $map: {
      input: { $objectToArray: { $ifNull: ['$specifications', {}] } },
      as: 'spec',
      in: { $regexMatch: { input: '$$spec.v', regex: escapeRegex(query.configuration.trim()), options: 'i' } },
    } }] };
  }
  return { filter, categoryName: query.categoryName?.trim(), sort: sorts[sort], page, limit };
}
