// voicePanelService.js
//
// Standalone voice-channel control panel system. Independent from JoinToCreate.
// Any member connected to a voice channel can be given control of that channel
// through this panel: the first person to use a panel button on a channel with
// no recorded owner automatically becomes its owner.

import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { logger } from '../utils/logger.js';
import { TitanBotError, ErrorTypes } from '../utils/errorHandler.js';
import { getVoicePanelChannelKey } from '../utils/database/keys.js';

const DEFAULT_STATE = {
    ownerId: null,
    trusted: [],
    banned: [],
    locked: false,
    hidden: false,
    meetingMode: false,
    status: null,
    colorEmoji: null,
};

export const COLOR_EMOJIS = {
    red: '🔴',
    orange: '🟠',
    yellow: '🟡',
    green: '🟢',
    blue: '🔵',
    purple: '🟣',
    black: '⚫',
    white: '⚪',
};

export async function getChannelState(client, guildId, channelId) {
    if (!client.db) {
        return { ...DEFAULT_STATE };
    }
    const raw = await client.db.get(getVoicePanelChannelKey(guildId, channelId), DEFAULT_STATE);
    return {
        ...DEFAULT_STATE,
        ...(raw || {}),
        trusted: Array.isArray(raw?.trusted) ? raw.trusted : [],
        banned: Array.isArray(raw?.banned) ? raw.banned : [],
    };
}

export async function saveChannelState(client, guildId, channelId, state) {
    if (!client.db) {
        return false;
    }
    await client.db.set(getVoicePanelChannelKey(guildId, channelId), state);
    return true;
}

export async function updateChannelState(client, guildId, channelId, updates) {
    const current = await getChannelState(client, guildId, channelId);
    const merged = { ...current, ...updates };
    await saveChannelState(client, guildId, channelId, merged);
    return merged;
}

/**
 * Resolves the voice channel the interacting member is connected to,
 * throwing a user-facing error if they're not in one.
 */
export function resolveMemberVoiceChannel(interaction) {
    const channel = interaction.member?.voice?.channel;
    if (!channel) {
        throw new TitanBotError(
            'Member not connected to a voice channel',
            ErrorTypes.VALIDATION,
            'لازم تكون داخل روم صوتي عشان تتحكم فيه من اللوحة.'
        );
    }
    return channel;
}

/**
 * Ensures the interacting member is allowed to manage the given channel:
 * either they already own it, they have Manage Server, or the channel has
 * no owner yet (in which case they become the owner automatically).
 */
export async function ensureCanManageChannel(client, interaction, channel) {
    const guildId = channel.guild.id;
    let state = await getChannelState(client, guildId, channel.id);

    const hasManageGuild = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild);

    if (!state.ownerId) {
        state = await updateChannelState(client, guildId, channel.id, { ownerId: interaction.user.id });
        return state;
    }

    if (state.ownerId === interaction.user.id || hasManageGuild) {
        return state;
    }

    throw new TitanBotError(
        'Member does not own the voice channel',
        ErrorTypes.PERMISSION,
        'هذا الروم مو ملكك. بس مالك الروم أو الإدارة يقدر يتحكم فيه من هالزر.'
    );
}

function botPermissionsIn(channel) {
    const me = channel.guild.members.me;
    return me ? channel.permissionsFor(me) : new PermissionsBitField();
}

function assertBotPermission(channel, permission, actionLabel) {
    if (!botPermissionsIn(channel).has(permission)) {
        throw new TitanBotError(
            `Bot lacks permission for action ${actionLabel}`,
            ErrorTypes.PERMISSION,
            `ما عندي صلاحية كافية عشان أسوي "${actionLabel}" في هذا الروم.`
        );
    }
}

export async function renameChannel(client, channel, newName) {
    assertBotPermission(channel, PermissionFlagsBits.ManageChannels, 'تغيير الاسم');
    const safeName = String(newName).trim().slice(0, 100) || channel.name;
    await channel.setName(safeName, 'Voice panel: rename');
    return safeName;
}

export async function setMemberLimit(client, channel, limit) {
    assertBotPermission(channel, PermissionFlagsBits.ManageChannels, 'حد الأعضاء');
    const clamped = Math.max(0, Math.min(99, Number(limit) || 0));
    await channel.setUserLimit(clamped, 'Voice panel: member limit');
    return clamped;
}

export async function setPrivacy(client, guildId, channel, locked) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'الخصوصية');
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
        Connect: locked ? false : null,
    });
    return updateChannelState(client, guildId, channel.id, { locked });
}

export async function setHidden(client, guildId, channel, hidden) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'غرفة الانتظار');
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
        ViewChannel: hidden ? false : null,
    });
    return updateChannelState(client, guildId, channel.id, { hidden });
}

export async function setMeetingMode(client, guildId, channel, enabled, ownerId, trusted = []) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'وضع الاجتماع');
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
        Speak: enabled ? false : null,
    });

    if (enabled) {
        if (ownerId) {
            await channel.permissionOverwrites.edit(ownerId, { Speak: true }).catch(() => {});
        }
        for (const trustedId of trusted) {
            await channel.permissionOverwrites.edit(trustedId, { Speak: true }).catch(() => {});
        }
    }

    return updateChannelState(client, guildId, channel.id, { meetingMode: enabled });
}

export async function setStatus(client, guildId, channel, status) {
    const text = String(status || '').trim().slice(0, 500);
    try {
        if (typeof channel.setStatus === 'function') {
            await channel.setStatus(text || null, 'Voice panel: status');
        }
    } catch (error) {
        logger.debug(`Voice panel: setStatus API unavailable/failed for channel ${channel.id}: ${error.message}`);
    }
    return updateChannelState(client, guildId, channel.id, { status: text || null });
}

export async function setColor(client, guildId, channel, colorKey) {
    assertBotPermission(channel, PermissionFlagsBits.ManageChannels, 'لون الحاوية');
    const emoji = COLOR_EMOJIS[colorKey] || null;

    const strippedName = channel.name.replace(new RegExp(`^(${Object.values(COLOR_EMOJIS).join('|')})\\s*`), '');
    const newName = emoji ? `${emoji} ${strippedName}` : strippedName;

    await channel.setName(newName.slice(0, 100), 'Voice panel: color');
    return updateChannelState(client, guildId, channel.id, { colorEmoji: emoji });
}

export async function trustMember(client, guildId, channel, userId) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'الثقة');
    await channel.permissionOverwrites.edit(userId, { Connect: true, ViewChannel: true });
    const state = await getChannelState(client, guildId, channel.id);
    const trusted = Array.from(new Set([...state.trusted, userId]));
    return updateChannelState(client, guildId, channel.id, { trusted });
}

export async function untrustMember(client, guildId, channel, userId) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'سحب الثقة');
    await channel.permissionOverwrites.delete(userId, 'Voice panel: revoke trust').catch(() => {});
    const state = await getChannelState(client, guildId, channel.id);
    const trusted = state.trusted.filter((id) => id !== userId);
    return updateChannelState(client, guildId, channel.id, { trusted });
}

export async function kickMember(client, channel, member) {
    assertBotPermission(channel, PermissionFlagsBits.MoveMembers, 'طرد');
    if (member.voice.channelId !== channel.id) {
        throw new TitanBotError('Target not in channel', ErrorTypes.VALIDATION, 'هذا العضو مو موجود في الروم حاليًا.');
    }
    await member.voice.disconnect('Voice panel: kick');
}

export async function banMember(client, guildId, channel, member) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'حظر');
    await channel.permissionOverwrites.edit(member.id, { Connect: false, ViewChannel: null });
    if (member.voice.channelId === channel.id) {
        await member.voice.disconnect('Voice panel: ban').catch(() => {});
    }
    const state = await getChannelState(client, guildId, channel.id);
    const banned = Array.from(new Set([...state.banned, member.id]));
    return updateChannelState(client, guildId, channel.id, { banned });
}

export async function unbanMember(client, guildId, channel, userId) {
    assertBotPermission(channel, PermissionFlagsBits.ManageRoles, 'رفع الحظر');
    await channel.permissionOverwrites.delete(userId, 'Voice panel: unban').catch(() => {});
    const state = await getChannelState(client, guildId, channel.id);
    const banned = state.banned.filter((id) => id !== userId);
    return updateChannelState(client, guildId, channel.id, { banned });
}

export async function setRegion(client, channel, region) {
    assertBotPermission(channel, PermissionFlagsBits.ManageChannels, 'تغيير المنطقة');
    await channel.setRTCRegion(region === 'auto' ? null : region, 'Voice panel: region change');
}

export async function toggleMuteMember(client, channel, member) {
    assertBotPermission(channel, PermissionFlagsBits.MuteMembers, 'كتم عضو');
    if (member.voice.channelId !== channel.id) {
        throw new TitanBotError('Target not in channel', ErrorTypes.VALIDATION, 'هذا العضو مو موجود في الروم حاليًا.');
    }
    const newState = !member.voice.serverMute;
    await member.voice.setMute(newState, 'Voice panel: toggle mute');
    return newState;
}

export async function toggleDeafenMember(client, channel, member) {
    assertBotPermission(channel, PermissionFlagsBits.DeafenMembers, 'إصمام عضو');
    if (member.voice.channelId !== channel.id) {
        throw new TitanBotError('Target not in channel', ErrorTypes.VALIDATION, 'هذا العضو مو موجود في الروم حاليًا.');
    }
    const newState = !member.voice.serverDeaf;
    await member.voice.setDeaf(newState, 'Voice panel: toggle deafen');
    return newState;
}

export async function claimOwnership(client, guildId, channel, userId) {
    const state = await getChannelState(client, guildId, channel.id);

    if (state.ownerId) {
        const currentOwnerStillHere = channel.members.has(state.ownerId);
        if (currentOwnerStillHere && state.ownerId !== userId) {
            throw new TitanBotError(
                'Owner still present',
                ErrorTypes.VALIDATION,
                'مالك الروم لسا موجود جوا، ما تقدر تاخذ الملكية.'
            );
        }
    }

    return updateChannelState(client, guildId, channel.id, { ownerId: userId });
}

export async function transferOwnership(client, guildId, channel, newOwnerId) {
    return updateChannelState(client, guildId, channel.id, { ownerId: newOwnerId });
}

export async function deleteChannel(client, channel) {
    assertBotPermission(channel, PermissionFlagsBits.ManageChannels, 'حذف الروم');
    await channel.delete('Voice panel: delete room');
}
