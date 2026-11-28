import { Company } from '../../types';
import { getPublicImageUrl } from '../media/imageUtils';
import { formatDateTime, formatRelativeTime } from '../../utils/formatters';

/**
 * Linhas do banco → o que as telas de unidade/setor consomem. Usados online
 * (assetTagsService) e sem internet (services/offline/availabilityBase).
 * `local_photo_url`: foto guardada no aparelho, ainda não enviada.
 */

export const mapUnitAssetTagGroups = (data: any[]) => {
        const groups: Record<string, {
            id: string,
            name: string,
            totalRate: number,
            count: number,
            lastUpdate: string
        }> = {};

        data.forEach((row: any) => {
            const tagId = row.asset_tag_id;
            if (!tagId) return;

            if (!groups[tagId]) {
                let sectorName = row.tag_description;
                if (sectorName && sectorName.includes(' - ')) {
                    sectorName = sectorName.split(' - ')[0];
                }
                if (!sectorName && row.asset_tag_tag_sub_description) {
                    sectorName = row.asset_tag_tag_sub_description.split(' > ')[0];
                }

                groups[tagId] = {
                    id: String(tagId),
                    name: sectorName || 'Setor Indefinido',
                    totalRate: 0,
                    count: 0,
                    lastUpdate: row.last_reported_at
                };
            }

            const rate = Number(row.last_asset_available_rate) || 0;
            groups[tagId].totalRate += rate;
            groups[tagId].count += 1;

            if (row.last_reported_at && (!groups[tagId].lastUpdate || new Date(row.last_reported_at) > new Date(groups[tagId].lastUpdate))) {
                groups[tagId].lastUpdate = row.last_reported_at;
            }
        });

        return Object.values(groups)
            .map(g => ({
                id: g.id,
                name: g.name,
                subtitle: `${g.count} Posiç${g.count === 1 ? 'ão' : 'ões'}`,
                progress: Math.round(g.totalRate * 100),
                lastUpdate: formatRelativeTime(g.lastUpdate),
                isAvailable: true
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
};

export const mapUnitAssetTagItems = (rows: any[], companies: Company[], reasons: any[], users: any[]) => {
    const companyMap = new Map<string, Company>(companies.map(c => [String(c.id), c]));
    const reasonsMap = new Map<string, string>(reasons.map(r => [String(r.id), r.description]));
    const usersMap = new Map<any, any>(users.map(u => [u.id, u]));

    return rows.map((item: any) => {
            let details = '';
            if (item.flow_rate_is_visible && item.last_flow_rate !== null) {
                details += `${item.last_flow_rate}${item.flow_rate_unit || 'l/s'} `;
            }
            if (item.power_is_visible && item.last_power !== null) {
                details += `${item.last_power}${item.power_unit || 'CV'} `;
            }

            const companyId = item.last_provider_company_id;
            const company = companyId ? companyMap.get(String(companyId)) : null;

            const reportedUser = item.last_reported_user_id ? usersMap.get(item.last_reported_user_id) : null;
            const unavailableReason = item.last_asset_unavailable_reason_id ? reasonsMap.get(String(item.last_asset_unavailable_reason_id)) : null;

            return {
                id: String(item.id),
                name: item.asset_tag_tag_sub_description || 'Desconhecido',
                details: details.trim(),
                subtitle: item.last_comments || '',
                unavailableReason: unavailableReason || null,
                status: item.last_is_available ? 'ready' : 'not_ready',
                time: item.last_reported_at ? formatDateTime(item.last_reported_at) : 'N/A',
                relativeTime: item.last_reported_at ? formatRelativeTime(item.last_reported_at) : '',
                companyAvatar: company?.logoUrl || null,
                reportedUserShortName: reportedUser?.name_short || 'N/D',
                reportedImage: item.local_photo_url ? item.local_photo_url : item.last_file_path && item.last_file_name
                    ? getPublicImageUrl(item.last_file_path, item.last_file_name, { width: 100, height: 100, resize: 'cover', format: 'origin' })
                    : null,
                reportedImageOriginal: item.local_photo_url ? item.local_photo_url : item.last_file_path && item.last_file_name
                    ? getPublicImageUrl(item.last_file_path, item.last_file_name, { format: 'origin' })
                    : null,
                isActive: item.is_active === true || item.is_active === 'true',
                originalData: item
            };
        });
};

export const mapUnitAssetTagDetail = (item: any, unitData: any, clientName: string | null) => {
    const clientId = item.client_id ?? unitData?.client_id ?? null;
        const companyLogoUrl = item.last_provider_company_file_path && item.last_provider_company_file_name
            ? getPublicImageUrl(item.last_provider_company_file_path, item.last_provider_company_file_name, { width: 100, height: 100, resize: 'contain' })
            : null;

        return {
            ...item,
            client_id: clientId,
            client_name: clientName,
            isAvailable: item.last_is_available ?? null,
            last_reported_by_name: item.last_user_full_name || item.last_user_name,
            last_reported_user_name_short: item.last_reported_user_name_short,
            last_reported_by_company_logo: companyLogoUrl,
            last_reported_image: item.local_photo_url ? item.local_photo_url : item.last_file_path && item.last_file_name
                ? getPublicImageUrl(item.last_file_path, item.last_file_name, { width: 400, height: 400, resize: 'cover' })
                : null,
            unit_latitude: unitData?.latitude ?? null,
            unit_longitude: unitData?.longitude ?? null,
        };
};
