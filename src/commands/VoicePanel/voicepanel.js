import {
    SlashCommandBuilder,
    PermissionFlagsBits,
    ChannelType,
    MessageFlags,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
} from 'discord.js';
import { createEmbed, successEmbed } from '../../utils/embeds.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

function buildPanelRows() {
    const buttons = [
        ['vp_btn:rename', '✏️', 'تغيير الاسم', ButtonStyle.Secondary],
        ['vp_btn:limit', '👥', 'حد الأعضاء', ButtonStyle.Secondary],
        ['vp_btn:privacy', '🔒', 'الخصوصية', ButtonStyle.Secondary],
        ['vp_btn:hidden', '🕐', 'غرفة الانتظار', ButtonStyle.Secondary],

        ['vp_btn:status', '💬', 'حالة الروم', ButtonStyle.Secondary],
        ['vp_btn:trust', '➕', 'الثقة', ButtonStyle.Success],
        ['vp_btn:untrust', '➖', 'سحب الثقة', ButtonStyle.Secondary],
        ['vp_btn:invite', '📞', 'دعوة', ButtonStyle.Secondary],

        ['vp_btn:kick', '🚫', 'طرد', ButtonStyle.Danger],
        ['vp_btn:ban', '⛔', 'حظر', ButtonStyle.Danger],
        ['vp_btn:unban', '✅', 'رفع الحظر', ButtonStyle.Success],
        ['vp_btn:region', '🌐', 'تغيير المنطقة', ButtonStyle.Secondary],

        ['vp_btn:mute', '🔇', 'كتم عضو', ButtonStyle.Danger],
        ['vp_btn:deafen', '🔕', 'إصمام عضو', ButtonStyle.Danger],
        ['vp_btn:color', '🎨', 'لون الحاوية', ButtonStyle.Secondary],
        ['vp_btn:trustedlist', '👤', 'الموثوقين', ButtonStyle.Secondary],

        ['vp_btn:meeting', '🔈', 'وضع الاجتماع', ButtonStyle.Secondary],
        ['vp_btn:claim', '👑', 'أخذ الملكية', ButtonStyle.Secondary],
        ['vp_btn:transfer', '🔄', 'نقل الملكية', ButtonStyle.Secondary],
        ['vp_btn:delete', '🗑️', 'حذف الروم', ButtonStyle.Danger],
    ];

    const rows = [];
    for (let i = 0; i < buttons.length; i += 4) {
        const row = new ActionRowBuilder();
        for (const [customId, emoji, label, style] of buttons.slice(i, i + 4)) {
            row.addComponents(
                new ButtonBuilder().setCustomId(customId).setEmoji(emoji).setLabel(label).setStyle(style)
            );
        }
        rows.push(row);
    }
    return rows;
}

export default {
    data: new SlashCommandBuilder()
        .setName('voicepanel')
        .setDescription('لوحة تحكم مستقلة للرومات الصوتية الخاصة.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addSubcommand((subcommand) =>
            subcommand
                .setName('setup')
                .setDescription('نشر لوحة التحكم في روم نصي محدد.')
                .addChannelOption((option) =>
                    option
                        .setName('channel')
                        .setDescription('الروم النصي المراد نشر اللوحة فيه')
                        .addChannelTypes(ChannelType.GuildText)
                        .setRequired(true)
                )
        ),
    category: 'utility',

    async execute(interaction) {
        await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

        const subcommand = interaction.options.getSubcommand();
        if (subcommand !== 'setup') return;

        const targetChannel = interaction.options.getChannel('channel');

        const panelEmbed = createEmbed({
            title: 'لوحة تحكم الروم الصوتي',
            description:
                'ادخل رومك الصوتي أول شي، وبعدين استخدم الأزرار تحت للتحكم فيه.\n' +
                'أول شخص يستخدم اللوحة على روم بدون مالك يصير هو المالك تلقائيًا.',
            color: 'primary',
        });

        await targetChannel.send({ embeds: [panelEmbed], components: buildPanelRows() });

        await InteractionHelper.safeEditReply(interaction, {
            embeds: [successEmbed('تم النشر', `تم نشر لوحة التحكم في ${targetChannel}.`)],
        });
    },
};
