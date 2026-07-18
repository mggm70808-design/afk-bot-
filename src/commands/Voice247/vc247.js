import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { successEmbed, infoEmbed } from '../../utils/embeds.js';
import { TitanBotError, ErrorTypes, replyUserError } from '../../utils/errorHandler.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getVoice247Config, enableVoice247, disableVoice247 } from '../../services/voice247Service.js';

export default {
    data: new SlashCommandBuilder()
        .setName('vc247')
        .setDescription('اجعل البوت يبقى متصل بروم صوتي محدد بشكل دائم (24/7).')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addSubcommand((subcommand) =>
            subcommand
                .setName('enable')
                .setDescription('تفعيل بقاء البوت في روم صوتي 24/7.')
                .addChannelOption((option) =>
                    option
                        .setName('channel')
                        .setDescription('الروم الصوتي المراد بقاء البوت فيه')
                        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
                        .setRequired(true)
                )
        )
        .addSubcommand((subcommand) =>
            subcommand
                .setName('disable')
                .setDescription('إيقاف نظام البقاء الدائم 24/7 وإخراج البوت من الروم.')
        )
        .addSubcommand((subcommand) =>
            subcommand
                .setName('status')
                .setDescription('عرض حالة نظام الأفك 24/7 الحالية.')
        ),
    category: 'utility',

    async execute(interaction, config, client) {
        try {
            await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });

            const subcommand = interaction.options.getSubcommand();

            if (subcommand === 'enable') {
                return await handleEnable(interaction, client);
            }

            if (subcommand === 'disable') {
                return await handleDisable(interaction, client);
            }

            if (subcommand === 'status') {
                return await handleStatus(interaction, client);
            }
        } catch (error) {
            if (error instanceof TitanBotError) {
                return replyUserError(interaction, { type: error.type, message: error.userMessage });
            }
            throw error;
        }
    },
};

async function handleEnable(interaction, client) {
    const channel = interaction.options.getChannel('channel');
    const guild = interaction.guild;

    const me = guild.members.me;
    const permissions = channel.permissionsFor(me);

    if (!permissions?.has(PermissionFlagsBits.ViewChannel) || !permissions?.has(PermissionFlagsBits.Connect)) {
        throw new TitanBotError(
            'Bot lacks Connect/ViewChannel permission for 24/7 channel',
            ErrorTypes.PERMISSION,
            `ما عندي صلاحية الدخول لروم ${channel}. تأكد إني أملك صلاحية **عرض القناة** و **الاتصال** فيه.`
        );
    }

    await enableVoice247(client, guild, channel.id);

    await InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('تم التفعيل', `البوت الآن بيبقى متصل في ${channel} بشكل دائم (24/7)، وبيرجع يتصل تلقائيًا لو انقطع الاتصال أو أعيد تشغيل البوت.`)],
    });
}

async function handleDisable(interaction, client) {
    const guild = interaction.guild;
    const currentConfig = await getVoice247Config(client, guild.id);

    if (!currentConfig.enabled) {
        return InteractionHelper.safeEditReply(interaction, {
            embeds: [infoEmbed('نظام 24/7 غير مفعّل', 'ما فيه إعداد فعّال حاليًا لهذا السيرفر.')],
        });
    }

    await disableVoice247(client, guild.id);

    await InteractionHelper.safeEditReply(interaction, {
        embeds: [successEmbed('تم الإيقاف', 'تم إيقاف نظام الأفك 24/7 وخروج البوت من الروم الصوتي.')],
    });
}

async function handleStatus(interaction, client) {
    const guild = interaction.guild;
    const currentConfig = await getVoice247Config(client, guild.id);

    if (!currentConfig.enabled || !currentConfig.channelId) {
        return InteractionHelper.safeEditReply(interaction, {
            embeds: [infoEmbed('حالة الأفك 24/7', 'النظام غير مفعّل حاليًا. استخدم `/vc247 enable` لتفعيله.')],
        });
    }

    const channel = await guild.channels.fetch(currentConfig.channelId).catch(() => null);
    const channelMention = channel ? `${channel}` : `\`${currentConfig.channelId}\` (محذوف)`;

    await InteractionHelper.safeEditReply(interaction, {
        embeds: [infoEmbed('حالة الأفك 24/7', `النظام **مفعّل** حاليًا في الروم: ${channelMention}`)],
    });
}
