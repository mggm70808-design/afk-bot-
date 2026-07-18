import { MessageFlags } from 'discord.js';
import { successEmbed } from '../../utils/embeds.js';
import { TitanBotError, ErrorTypes, replyUserError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import {
    ensureCanManageChannel,
    trustMember,
    untrustMember,
    kickMember,
    banMember,
    unbanMember,
    toggleMuteMember,
    toggleDeafenMember,
    transferOwnership,
    setColor,
    setRegion,
} from '../../services/voicePanelService.js';

async function fetchAuthorizedChannel(client, interaction, channelId) {
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel) {
        throw new TitanBotError('Channel no longer exists', ErrorTypes.VALIDATION, 'هذا الروم غير موجود بعد الآن.');
    }
    await ensureCanManageChannel(client, interaction, channel);
    return channel;
}

const userPickHandler = {
    name: 'vp_pick',
    async execute(interaction, client, args) {
        const [action, channelId] = args;

        try {
            const channel = await fetchAuthorizedChannel(client, interaction, channelId);
            const targetId = interaction.values[0];

            if (targetId === interaction.user.id && ['kick', 'ban'].includes(action)) {
                throw new TitanBotError('Cannot target self', ErrorTypes.VALIDATION, 'ما تقدر تسوي هذا الإجراء على نفسك.');
            }

            if (['trust', 'untrust', 'unban', 'transfer'].includes(action)) {
                if (action === 'trust') {
                    await trustMember(client, channel.guild.id, channel, targetId);
                    return reply(interaction, `تم إعطاء <@${targetId}> صلاحية الثقة.`);
                }
                if (action === 'untrust') {
                    await untrustMember(client, channel.guild.id, channel, targetId);
                    return reply(interaction, `تم سحب الثقة من <@${targetId}>.`);
                }
                if (action === 'unban') {
                    await unbanMember(client, channel.guild.id, channel, targetId);
                    return reply(interaction, `تم رفع الحظر عن <@${targetId}>.`);
                }
                if (action === 'transfer') {
                    await transferOwnership(client, channel.guild.id, channel, targetId);
                    return reply(interaction, `تم نقل ملكية الروم إلى <@${targetId}>.`);
                }
            }

            const member = await interaction.guild.members.fetch(targetId).catch(() => null);
            if (!member) {
                throw new TitanBotError('Member not found', ErrorTypes.VALIDATION, 'هذا العضو غير موجود في السيرفر.');
            }

            if (action === 'kick') {
                await kickMember(client, channel, member);
                return reply(interaction, `تم طرد <@${targetId}> من الروم.`);
            }
            if (action === 'ban') {
                await banMember(client, channel.guild.id, channel, member);
                return reply(interaction, `تم حظر <@${targetId}> من الروم.`);
            }
            if (action === 'mute') {
                const muted = await toggleMuteMember(client, channel, member);
                return reply(interaction, muted ? `تم كتم <@${targetId}>.` : `تم إلغاء كتم <@${targetId}>.`);
            }
            if (action === 'deafen') {
                const deafened = await toggleDeafenMember(client, channel, member);
                return reply(interaction, deafened ? `تم إصمام <@${targetId}>.` : `تم إلغاء إصمام <@${targetId}>.`);
            }

            return reply(interaction, 'إجراء غير معروف.');
        } catch (error) {
            if (error instanceof TitanBotError) {
                return replyUserError(interaction, { type: error.type, message: error.userMessage });
            }
            throw error;
        }
    },
};

const stringSelectHandler = {
    name: 'vp_select',
    async execute(interaction, client, args) {
        const [action, channelId] = args;

        try {
            const channel = await fetchAuthorizedChannel(client, interaction, channelId);
            const value = interaction.values[0];

            if (action === 'color') {
                await setColor(client, channel.guild.id, channel, value);
                return reply(interaction, 'تم تحديث لون الحاوية.');
            }

            if (action === 'region') {
                await setRegion(client, channel, value);
                return reply(interaction, 'تم تحديث منطقة السيرفر الصوتية.');
            }

            return reply(interaction, 'إجراء غير معروف.');
        } catch (error) {
            if (error instanceof TitanBotError) {
                return replyUserError(interaction, { type: error.type, message: error.userMessage });
            }
            throw error;
        }
    },
};

async function reply(interaction, text) {
    return InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed('تم', text)],
        components: [],
        flags: MessageFlags.Ephemeral,
    });
}

export default [userPickHandler, stringSelectHandler];
