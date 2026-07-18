import {
    MessageFlags,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    UserSelectMenuBuilder,
    StringSelectMenuBuilder,
} from 'discord.js';
import { successEmbed, infoEmbed, warningEmbed } from '../../utils/embeds.js';
import { TitanBotError, ErrorTypes, replyUserError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import {
    getChannelState,
    resolveMemberVoiceChannel,
    ensureCanManageChannel,
    setPrivacy,
    setHidden,
    setMeetingMode,
    claimOwnership,
    deleteChannel,
    COLOR_EMOJIS,
} from '../../services/voicePanelService.js';

const REGION_CHOICES = [
    { label: 'تلقائي', value: 'auto' },
    { label: 'Rotterdam', value: 'rotterdam' },
    { label: 'Frankfurt', value: 'frankfurt' },
    { label: 'London', value: 'london' },
    { label: 'US East', value: 'us-east' },
    { label: 'US West', value: 'us-west' },
    { label: 'US Central', value: 'us-central' },
    { label: 'Singapore', value: 'singapore' },
    { label: 'India', value: 'india' },
    { label: 'Dubai', value: 'dubai' },
    { label: 'Sydney', value: 'sydney' },
    { label: 'Brazil', value: 'brazil' },
    { label: 'Hong Kong', value: 'hongkong' },
    { label: 'Japan', value: 'japan' },
];

async function resolveAndAuthorize(client, interaction) {
    const channel = resolveMemberVoiceChannel(interaction);
    const state = await ensureCanManageChannel(client, interaction, channel);
    return { channel, state };
}

function userSelectPrompt(action, channelId, placeholder) {
    const row = new ActionRowBuilder().addComponents(
        new UserSelectMenuBuilder()
            .setCustomId(`vp_pick:${action}:${channelId}`)
            .setPlaceholder(placeholder)
            .setMinValues(1)
            .setMaxValues(1)
    );
    return row;
}

function renameModal(channelId, currentName) {
    return new ModalBuilder()
        .setCustomId(`vp_modal:rename:${channelId}`)
        .setTitle('تغيير اسم الروم')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('value')
                    .setLabel('الاسم الجديد')
                    .setStyle(TextInputStyle.Short)
                    .setMaxLength(100)
                    .setValue(currentName?.slice(0, 100) || '')
                    .setRequired(true)
            )
        );
}

function limitModal(channelId, currentLimit) {
    return new ModalBuilder()
        .setCustomId(`vp_modal:limit:${channelId}`)
        .setTitle('حد الأعضاء')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('value')
                    .setLabel('العدد الأقصى (0 = بدون حد، أقصى 99)')
                    .setStyle(TextInputStyle.Short)
                    .setMaxLength(2)
                    .setValue(String(currentLimit ?? 0))
                    .setRequired(true)
            )
        );
}

function statusModal(channelId, currentStatus) {
    return new ModalBuilder()
        .setCustomId(`vp_modal:status:${channelId}`)
        .setTitle('حالة الروم')
        .addComponents(
            new ActionRowBuilder().addComponents(
                new TextInputBuilder()
                    .setCustomId('value')
                    .setLabel('نص الحالة (اتركه فاضي للمسح)')
                    .setStyle(TextInputStyle.Short)
                    .setMaxLength(100)
                    .setRequired(false)
                    .setValue(currentStatus || '')
            )
        );
}

function colorSelectRow(channelId) {
    const menu = new StringSelectMenuBuilder()
        .setCustomId(`vp_select:color:${channelId}`)
        .setPlaceholder('اختر لون الحاوية')
        .addOptions(
            Object.entries(COLOR_EMOJIS).map(([value, emoji]) => ({
                label: value,
                value,
                emoji,
            }))
        );
    return new ActionRowBuilder().addComponents(menu);
}

function regionSelectRow(channelId) {
    const menu = new StringSelectMenuBuilder()
        .setCustomId(`vp_select:region:${channelId}`)
        .setPlaceholder('اختر منطقة السيرفر الصوتية')
        .addOptions(REGION_CHOICES.map((r) => ({ label: r.label, value: r.value })));
    return new ActionRowBuilder().addComponents(menu);
}

async function handleRename(interaction, channel) {
    await InteractionHelper.safeShowModal(interaction, renameModal(channel.id, channel.name));
}

async function handleLimit(interaction, channel) {
    await InteractionHelper.safeShowModal(interaction, limitModal(channel.id, channel.userLimit));
}

async function handleStatus(interaction, client, channel) {
    const state = await getChannelState(client, channel.guild.id, channel.id);
    await InteractionHelper.safeShowModal(interaction, statusModal(channel.id, state.status));
}

async function handlePrivacyToggle(interaction, client, channel, state) {
    const updated = await setPrivacy(client, channel.guild.id, channel, !state.locked);
    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed(updated.locked ? 'تم قفل الروم' : 'تم فتح الروم', updated.locked ? 'محد يقدر ينضم غير المالك والموثوقين.' : 'الروم صار مفتوح للجميع.')],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleHiddenToggle(interaction, client, channel, state) {
    const updated = await setHidden(client, channel.guild.id, channel, !state.hidden);
    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed(updated.hidden ? 'تم تفعيل غرفة الانتظار' : 'تم إيقاف غرفة الانتظار', updated.hidden ? 'الروم صار مخفي عن الجميع إلا المالك والموثوقين.' : 'الروم صار ظاهر للجميع.')],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleMeetingToggle(interaction, client, channel, state) {
    const updated = await setMeetingMode(client, channel.guild.id, channel, !state.meetingMode, state.ownerId, state.trusted);
    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed(updated.meetingMode ? 'تم تفعيل وضع الاجتماع' : 'تم إيقاف وضع الاجتماع', updated.meetingMode ? 'محد يقدر يتكلم غير المالك والموثوقين.' : 'الكل يقدر يتكلم بشكل طبيعي.')],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleInvite(interaction, channel) {
    const invite = await channel.createInvite({ maxAge: 3600, maxUses: 0, unique: true }).catch(() => null);
    if (!invite) {
        throw new TitanBotError('Failed to create invite', ErrorTypes.DISCORD_API, 'ما قدرت أسوي دعوة للروم، تأكد إن عندي صلاحية إنشاء دعوات.');
    }
    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed('رابط الدعوة', `${invite.url}\nصالح لمدة ساعة.`)],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleTrustedList(interaction, client, channel) {
    const state = await getChannelState(client, channel.guild.id, channel.id);
    const ownerLine = state.ownerId ? `👑 <@${state.ownerId}> (المالك)` : 'بدون مالك';
    const trustedLines = state.trusted.length > 0 ? state.trusted.map((id) => `• <@${id}>`).join('\n') : 'ما فيه أعضاء موثوقين حاليًا.';

    await InteractionHelper.safeReply(interaction, {
        embeds: [infoEmbed('الموثوقين', `${ownerLine}\n\n${trustedLines}`)],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleClaim(interaction, client, channel) {
    const updated = await claimOwnership(client, channel.guild.id, channel, interaction.user.id);
    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed('تم أخذ الملكية', `صرت أنت مالك ${channel} الآن.`)],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleDeletePrompt(interaction, channel) {
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`vp_btn:delete_confirm:${channel.id}`).setLabel('تأكيد الحذف').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('vp_btn:delete_cancel').setLabel('إلغاء').setStyle(ButtonStyle.Secondary)
    );
    await InteractionHelper.safeReply(interaction, {
        embeds: [warningEmbed('تأكيد الحذف', `متأكد إنك تبي تحذف ${channel}؟ هذا الإجراء ما يترجع.`)],
        components: [row],
        flags: MessageFlags.Ephemeral,
    });
}

async function handleDeleteConfirm(interaction, client, channelId) {
    const channel = await interaction.guild.channels.fetch(channelId).catch(() => null);
    if (!channel) {
        return InteractionHelper.safeReply(interaction, {
            embeds: [infoEmbed('الروم غير موجود', 'يبدو إن الروم محذوف أصلًا.')],
            flags: MessageFlags.Ephemeral,
        });
    }

    await ensureCanManageChannel(client, interaction, channel);
    await deleteChannel(client, channel);

    await InteractionHelper.safeReply(interaction, {
        embeds: [successEmbed('تم الحذف', 'تم حذف الروم الصوتي بنجاح.')],
        flags: MessageFlags.Ephemeral,
    });
}

const SIMPLE_MEMBER_PICK_ACTIONS = {
    trust: 'اختر العضو المراد إعطاؤه الثقة',
    untrust: 'اختر العضو المراد سحب الثقة منه',
    kick: 'اختر العضو المراد طرده',
    ban: 'اختر العضو المراد حظره',
    unban: 'اختر العضو المراد رفع الحظر عنه',
    mute: 'اختر العضو المراد كتمه/إلغاء كتمه',
    deafen: 'اختر العضو المراد إصمامه/إلغاء إصمامه',
    transfer: 'اختر العضو المراد نقل الملكية له',
};

export default {
    name: 'vp_btn',
    async execute(interaction, client, args) {
        const [action, extra] = args;

        try {
            if (action === 'delete_cancel') {
                return InteractionHelper.safeReply(interaction, {
                    embeds: [infoEmbed('تم الإلغاء', 'تم إلغاء عملية الحذف.')],
                    flags: MessageFlags.Ephemeral,
                });
            }

            if (action === 'delete_confirm') {
                return await handleDeleteConfirm(interaction, client, extra);
            }

            if (action === 'claim') {
                const channel = resolveMemberVoiceChannel(interaction);
                return await handleClaim(interaction, client, channel);
            }

            const { channel, state } = await resolveAndAuthorize(client, interaction);

            if (SIMPLE_MEMBER_PICK_ACTIONS[action]) {
                return InteractionHelper.safeReply(interaction, {
                    content: SIMPLE_MEMBER_PICK_ACTIONS[action],
                    components: [userSelectPrompt(action, channel.id, SIMPLE_MEMBER_PICK_ACTIONS[action])],
                    flags: MessageFlags.Ephemeral,
                });
            }

            switch (action) {
                case 'rename':
                    return await handleRename(interaction, channel);
                case 'limit':
                    return await handleLimit(interaction, channel);
                case 'status':
                    return await handleStatus(interaction, client, channel);
                case 'privacy':
                    return await handlePrivacyToggle(interaction, client, channel, state);
                case 'hidden':
                    return await handleHiddenToggle(interaction, client, channel, state);
                case 'meeting':
                    return await handleMeetingToggle(interaction, client, channel, state);
                case 'invite':
                    return await handleInvite(interaction, channel);
                case 'trustedlist':
                    return await handleTrustedList(interaction, client, channel);
                case 'color':
                    return InteractionHelper.safeReply(interaction, {
                        content: 'اختر لون الحاوية:',
                        components: [colorSelectRow(channel.id)],
                        flags: MessageFlags.Ephemeral,
                    });
                case 'region':
                    return InteractionHelper.safeReply(interaction, {
                        content: 'اختر منطقة السيرفر:',
                        components: [regionSelectRow(channel.id)],
                        flags: MessageFlags.Ephemeral,
                    });
                case 'delete':
                    return await handleDeletePrompt(interaction, channel);
                default:
                    return InteractionHelper.safeReply(interaction, {
                        embeds: [infoEmbed('غير متاح', 'هذا الزر غير متاح حاليًا.')],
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
