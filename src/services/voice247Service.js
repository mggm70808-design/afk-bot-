// voice247Service.js
//
// Keeps the bot connected to a specific voice channel around the clock ("24/7").
// The bot joins the configured channel, stays there (self-muted/self-deafened,
// no audio playback), and automatically reconnects if it gets disconnected
// (e.g. network hiccup, Discord voice server move, or a restart of the bot).

import { joinVoiceChannel, VoiceConnectionStatus, entersState, getVoiceConnection } from '@discordjs/voice';
import { logger } from '../utils/logger.js';
import { getVoice247ConfigKey } from '../utils/database/keys.js';

const RECONNECT_DELAY_MS = 10_000;
const DEFAULT_CONFIG = { enabled: false, channelId: null };

function getReconnectMap(client) {
    if (!client.voice247Reconnects) {
        client.voice247Reconnects = new Map();
    }
    return client.voice247Reconnects;
}

function getConnectionMap(client) {
    if (!client.voice247Connections) {
        client.voice247Connections = new Map();
    }
    return client.voice247Connections;
}

function clearScheduledReconnect(client, guildId) {
    const timers = getReconnectMap(client);
    const existing = timers.get(guildId);
    if (existing) {
        clearTimeout(existing);
        timers.delete(guildId);
    }
}

export async function getVoice247Config(client, guildId) {
    if (!client.db) {
        logger.warn('Database not available for getVoice247Config');
        return { ...DEFAULT_CONFIG };
    }

    try {
        const raw = await client.db.get(getVoice247ConfigKey(guildId), DEFAULT_CONFIG);
        return { ...DEFAULT_CONFIG, ...(raw || {}) };
    } catch (error) {
        logger.error(`Error reading voice247 config for guild ${guildId}:`, error);
        return { ...DEFAULT_CONFIG };
    }
}

async function saveVoice247Config(client, guildId, config) {
    if (!client.db) {
        logger.warn('Database not available for saveVoice247Config');
        return false;
    }
    await client.db.set(getVoice247ConfigKey(guildId), config);
    return true;
}

function destroyExistingConnection(client, guildId) {
    clearScheduledReconnect(client, guildId);

    const tracked = getConnectionMap(client).get(guildId) || getVoiceConnection(guildId);
    if (tracked) {
        try {
            tracked.removeAllListeners();
            tracked.destroy();
        } catch (error) {
            logger.debug(`Voice247: ignoring error while destroying old connection in ${guildId}: ${error.message}`);
        }
    }
    getConnectionMap(client).delete(guildId);
}

function scheduleReconnect(client, guildId) {
    clearScheduledReconnect(client, guildId);

    const timer = setTimeout(() => {
        getReconnectMap(client).delete(guildId);
        attemptRejoin(client, guildId).catch((error) => {
            logger.error(`Voice247: scheduled reconnect failed for guild ${guildId}:`, error);
        });
    }, RECONNECT_DELAY_MS);

    getReconnectMap(client).set(guildId, timer);
}

export function connectToChannel(client, guild, channelId) {
    destroyExistingConnection(client, guild.id);

    try {
        const connection = joinVoiceChannel({
            channelId,
            guildId: guild.id,
            adapterCreator: guild.voiceAdapterCreator,
            selfDeaf: true,
            selfMute: true,
        });

        connection.on(VoiceConnectionStatus.Disconnected, async () => {
            try {
                await Promise.race([
                    entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
                    entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
                ]);
            } catch {
                logger.warn(`Voice247: connection lost in guild ${guild.id}, scheduling reconnect`);
                try {
                    connection.destroy();
                } catch {
                    // already destroyed
                }
                getConnectionMap(client).delete(guild.id);
                scheduleReconnect(client, guild.id);
            }
        });

        connection.on(VoiceConnectionStatus.Destroyed, () => {
            getConnectionMap(client).delete(guild.id);
        });

        connection.on('error', (error) => {
            logger.warn(`Voice247: connection error in guild ${guild.id}: ${error.message}`);
        });

        getConnectionMap(client).set(guild.id, connection);
        return connection;
    } catch (error) {
        logger.error(`Voice247: failed to join channel ${channelId} in guild ${guild.id}:`, error);
        scheduleReconnect(client, guild.id);
        return null;
    }
}

export async function attemptRejoin(client, guildId) {
    const config = await getVoice247Config(client, guildId);
    if (!config.enabled || !config.channelId) {
        return;
    }

    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
        return;
    }

    const channel = await guild.channels.fetch(config.channelId).catch(() => null);
    if (!channel) {
        logger.warn(`Voice247: configured channel ${config.channelId} not found in guild ${guildId}, disabling`);
        await saveVoice247Config(client, guildId, { enabled: false, channelId: null });
        return;
    }

    const me = guild.members.me;
    const perms = me ? channel.permissionsFor(me) : null;
    if (!perms?.has('Connect') || !perms?.has('ViewChannel')) {
        logger.warn(`Voice247: missing permissions to join ${config.channelId} in guild ${guildId}`);
        return;
    }

    connectToChannel(client, guild, config.channelId);
}

export async function enableVoice247(client, guild, channelId) {
    await saveVoice247Config(client, guild.id, { enabled: true, channelId });
    connectToChannel(client, guild, channelId);
    return true;
}

export async function disableVoice247(client, guildId) {
    await saveVoice247Config(client, guildId, { enabled: false, channelId: null });
    destroyExistingConnection(client, guildId);
    return true;
}

export async function reconnectAll247(client) {
    let attempted = 0;

    for (const guild of client.guilds.cache.values()) {
        try {
            const config = await getVoice247Config(client, guild.id);
            if (config.enabled && config.channelId) {
                attempted += 1;
                await attemptRejoin(client, guild.id);
            }
        } catch (error) {
            logger.error(`Voice247: error reconnecting for guild ${guild.id}:`, error);
        }
    }

    if (attempted > 0) {
        logger.info(`Voice247: attempted to reconnect ${attempted} guild(s) on startup`);
    }
}

// Called from voiceStateUpdate when the bot itself is force-disconnected
// (kicked from the channel, channel deleted, moved by a staff member, etc.)
export async function handleBotVoiceStateChange(client, oldState, newState) {
    if (newState.member?.id !== client.user?.id) {
        return;
    }

    const guildId = newState.guild?.id || oldState.guild?.id;
    if (!guildId) {
        return;
    }

    // Bot left voice entirely (kicked, disconnected, channel deleted)
    if (oldState.channelId && !newState.channelId) {
        const config = await getVoice247Config(client, guildId);
        if (config.enabled && config.channelId) {
            logger.info(`Voice247: bot was disconnected from ${oldState.channelId} in guild ${guildId}, rejoining`);
            scheduleReconnect(client, guildId);
        }
    }
}
