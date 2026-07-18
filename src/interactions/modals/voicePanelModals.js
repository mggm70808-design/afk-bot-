import { MessageFlags } from 'discord.js';
import { successEmbed } from '../../utils/embeds.js';
import { TitanBotError, ErrorTypes, replyUserError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { ensureCanManageChannel, renameChannel, setMemberLimit, setStatus } from '../../services/voicePanelService.js';

async function fetchAuthorizedChannel(client, interaction, channelId) {
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel) {
        throw new TitanBotError('Channel no longer exists', ErrorTypes.VALIDATION, 'هذا الروم غير موجود بعد الآن.');
    }
    await ensureCanManageChannel(client, interaction, channel);
    return channel;
}

export default {
    name: 'vp_modal',
    async execute(interaction, client, args) {
        const [action, channelId] = args;

        try {
            const channel = await fetchAuthorizedChannel(client, interaction, channelId);
            const value = interaction.fields.getTextInputValue('value');

            if (action === 'rename') {
                const newName = await renameChannel(client, channel, value);
                return InteractionHelper.safeReply(interaction, {
                    embeds: [successEmbed('تم التغيير', `اسم الروم صار: **${newName}**`)],
                    flags: MessageFlags.Ephemeral,
                });
            }

            if (action === 'limit') {
                const parsed = Number(value);
                if (!Number.isFinite(parsed) || parsed < 0 || parsed > 99) {
                    throw new TitanBotError('Invalid limit', ErrorTypes.VALIDATION, 'أدخل رقم صحيح بين 0 و 99.');
                }
                const newLimit = await setMemberLimit(client, channel, parsed);
                return InteractionHelper.safeReply(interaction, {
                    embeds: [successEmbed('تم التغيير', newLimit === 0 ? 'ما فيه حد أقصى للأعضاء الآن.' : `الحد الأقصى صار: **${newLimit}**`)],
                    flags: MessageFlags.Ephemeral,
                });
            }

            if (action === 'status') {
                await setStatus(client, channel.guild.id, channel, value);
                return InteractionHelper.safeReply(interaction, {
                    embeds: [successEmbed('تم التحديث', value ? `تم تعيين حالة الروم: **${value}**` : 'تم مسح حالة الروم.')],
                    flags: MessageFlags.Ephemeral,
                });
            }
        } catch (error) {
            if (error instanceof TitanBotError) {
                return replyUserError(interaction, { type: error.type, message: error.userMessage });
            }
            throw error;
        }
    },
};
