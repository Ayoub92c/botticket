const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField, ChannelType } = require('discord.js');
const fs = require('fs');
const path = require('path');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
  ],
  partials: ['CHANNEL', 'MESSAGE'],
});

// Charger la config
const config = require('./config.json');

// Stocker les tickets en mémoire (ou utiliser tickets.json)
let tickets = {};
const TICKETS_FILE = './tickets.json';

function loadTickets() {
  if (fs.existsSync(TICKETS_FILE)) {
    tickets = JSON.parse(fs.readFileSync(TICKETS_FILE, 'utf8'));
  }
}

function saveTickets() {
  fs.writeFileSync(TICKETS_FILE, JSON.stringify(tickets, null, 2));
}

loadTickets();

// ─── PRÊT ───────────────────────────────────────────────────────────────────
client.once('ready', () => {
  console.log(`✅ Connecté en tant que ${client.user.tag}`);
  client.user.setActivity('📩 !ticket pour ouvrir un ticket', { type: 3 });
});

// ─── MESSAGES ────────────────────────────────────────────────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  // === COMMANDES SERVEUR ===
  if (message.guild) {
    // !setup — envoyer le panel de tickets
    if (message.content === '!setup') {
      if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
        return message.reply('❌ Tu dois être administrateur pour utiliser cette commande.');
      }

      const embed = new EmbedBuilder()
        .setTitle(" `🎫` **Support — Ouvrir un Ticket**")
        .setDescription(
          'Besoin d\'aide ? Clique sur le bouton ci-dessous pour ouvrir un ticket.\n\n' +
          '> Un membre du staff vous contactera en **message privé** dès que possible.\n\n' +
          '⚠️ Assurez-vous d\'avoir vos **MP activés** pour ce serveur.'
        )
        .setColor(0x5865F2)
        .setFooter({ text: config.serverName || 'Support', iconURL: message.guild.iconURL() })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('open_ticket')
          .setLabel('📩 Ouvrir un Ticket')
          .setStyle(ButtonStyle.Primary),
      );

      await message.channel.send({ embeds: [embed], components: [row] });
      await message.delete().catch(() => {});
    }

    // !ticket — ouvrir un ticket via commande
    if (message.content.startsWith('!ticket')) {
      const sujet = message.content.slice('!ticket'.length).trim() || 'Pas de sujet précisé';
      await openTicket(message.author, message.guild, sujet, message);
    }

    // !close — fermer un ticket (staff seulement, dans le canal du ticket)
    if (message.content === '!close') {
      const ticket = Object.values(tickets).find(
        (t) => t.channelId === message.channel.id && t.status === 'open'
      );
      if (!ticket) return;

      const isStaff = message.member.roles.cache.has(config.staffRoleId) ||
        message.member.permissions.has(PermissionsBitField.Flags.ManageChannels);
      if (!isStaff) return message.reply('❌ Seul le staff peut fermer un ticket.');

      await closeTicket(ticket, message.author, message.guild);
    }

    // !tickets — liste des tickets ouverts (staff)
    if (message.content === '!tickets') {
      const isStaff = message.member.roles.cache.has(config.staffRoleId) ||
        message.member.permissions.has(PermissionsBitField.Flags.ManageChannels);
      if (!isStaff) return;

      const openTickets = Object.values(tickets).filter((t) => t.status === 'open');
      if (openTickets.length === 0) {
        return message.reply('✅ Aucun ticket ouvert actuellement.');
      }

      const list = openTickets
        .map((t, i) => `**#${i + 1}** — <@${t.userId}> | Sujet: ${t.subject} | <#${t.channelId}>`)
        .join('\n');

      const embed = new EmbedBuilder()
        .setTitle(`📋 Tickets ouverts (${openTickets.length})`)
        .setDescription(list)
        .setColor(0xFEE75C);

      message.reply({ embeds: [embed] });
    }
  }

  // === MESSAGES EN MP (relais vers le canal du ticket) ===
  if (!message.guild && message.channel.type === ChannelType.DM) {
    const ticket = Object.values(tickets).find(
      (t) => t.userId === message.author.id && t.status === 'open'
    );
    if (!ticket) return;

    const guild = client.guilds.cache.get(ticket.guildId);
    if (!guild) return;

    const channel = guild.channels.cache.get(ticket.channelId);
    if (!channel) return;

    const embed = new EmbedBuilder()
      .setAuthor({ name: message.author.tag, iconURL: message.author.displayAvatarURL() })
      .setDescription(message.content || '*[Média sans texte]*')
      .setColor(0x57F287)
      .setFooter({ text: '📩 Message reçu du membre' })
      .setTimestamp();

    // Relayer les pièces jointes
    const files = message.attachments.map((a) => a.url);
    await channel.send({ embeds: [embed], files });

    // Confirmer l'envoi à l'utilisateur
    await message.react('✅');
  }
});

// ─── INTERACTIONS (boutons) ───────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  // Ouvrir un ticket via bouton
  if (interaction.customId === 'open_ticket') {
    await interaction.deferReply({ ephemeral: true });
    await openTicket(interaction.user, interaction.guild, 'Demande d\'aide', null, interaction);
  }

  // Fermer un ticket via bouton
  if (interaction.customId === 'close_ticket') {
    const ticket = Object.values(tickets).find(
      (t) => t.channelId === interaction.channel.id && t.status === 'open'
    );
    if (!ticket) return interaction.reply({ content: '❌ Ticket introuvable.', ephemeral: true });

    const isStaff = interaction.member.roles.cache.has(config.staffRoleId) ||
      interaction.member.permissions.has(PermissionsBitField.Flags.ManageChannels);

    const isOwner = interaction.user.id === ticket.userId;
    if (!isStaff && !isOwner) {
      return interaction.reply({ content: '❌ Tu ne peux pas fermer ce ticket.', ephemeral: true });
    }

    await interaction.reply({ content: '🔒 Fermeture du ticket...', ephemeral: true });
    await closeTicket(ticket, interaction.user, interaction.guild);
  }
});

// ─── FONCTIONS ────────────────────────────────────────────────────────────────

async function openTicket(user, guild, subject, message = null, interaction = null) {
  // Vérifier si l'utilisateur a déjà un ticket ouvert
  const existing = Object.values(tickets).find(
    (t) => t.userId === user.id && t.guildId === guild.id && t.status === 'open'
  );

  if (existing) {
    const msg = `⚠️ Tu as déjà un ticket ouvert : <#${existing.channelId}>`;
    if (interaction) return interaction.editReply({ content: msg });
    if (message) return message.reply(msg);
    return;
  }

  // Créer le canal de ticket
  const ticketNumber = Object.keys(tickets).length + 1;
  const channelName = `ticket-${user.username.toLowerCase().replace(/[^a-z0-9]/g, '')}-${ticketNumber}`;

  let category = guild.channels.cache.find(
    (c) => c.type === ChannelType.GuildCategory && c.id === config.categoryId
  );

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: category?.id || null,
    permissionOverwrites: [
      { id: guild.roles.everyone, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: user.id, deny: [PermissionsBitField.Flags.ViewChannel] }, // Membre ne voit PAS le canal
      ...(config.staffRoleId ? [{
        id: config.staffRoleId,
        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
        ],
      }] : []),
    ],
  });

  // Sauvegarder le ticket
  const ticketId = `${user.id}-${Date.now()}`;
  tickets[ticketId] = {
    id: ticketId,
    userId: user.id,
    userTag: user.tag,
    guildId: guild.id,
    channelId: channel.id,
    subject,
    status: 'open',
    openedAt: new Date().toISOString(),
  };
  saveTickets();

  // Embed dans le canal du ticket (côté staff)
  const staffEmbed = new EmbedBuilder()
    .setTitle(`🎫 Ticket #${ticketNumber} — ${user.tag}`)
    .setDescription(
      `**Utilisateur :** <@${user.id}>\n` +
      `**Sujet :** ${subject}\n` +
      `**Ouvert le :** <t:${Math.floor(Date.now() / 1000)}:F>\n\n` +
      `> Les messages envoyés ici seront relayés en **MP** à l'utilisateur.\n` +
      `> Les réponses de l'utilisateur apparaîtront dans ce canal.`
    )
    .setColor(0x5865F2)
    .setThumbnail(user.displayAvatarURL())
    .setFooter({ text: `ID Ticket: ${ticketId}` });

  const closeBtn = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('close_ticket')
      .setLabel('🔒 Fermer le ticket')
      .setStyle(ButtonStyle.Danger),
  );

  await channel.send({ embeds: [staffEmbed], components: [closeBtn] });

  // Mention du staff
  if (config.staffRoleId) {
    await channel.send(`<@&${config.staffRoleId}> — Nouveau ticket de <@${user.id}>`);
  }

  // Envoyer un MP à l'utilisateur
  try {
    const userEmbed = new EmbedBuilder()
      .setTitle(" `🎫` **Ton ticket a été ouvert !**")
      .setDescription(
        `Bienvenue dans le support de **${guild.name}** !\n\n` +
        `**Sujet :** ${subject}\n\n` +
        `Tu peux **répondre directement ici en MP** et le staff recevra ton message.\n` +
        `Dès qu'un membre du staff répondra, tu recevras son message ici.\n\n` +
        `Pour fermer ton ticket, envoie \`!fermer\` en MP.`
      )
      .setColor(0x57F287)
      .setFooter({ text: guild.name, iconURL: guild.iconURL() })
      .setTimestamp();

    await user.send({ embeds: [userEmbed] });
  } catch (err) {
    await channel.send(`⚠️ Impossible d'envoyer un MP à <@${user.id}>. Il a peut-être les MPs désactivés.`);
  }

  const successMsg = `✅ Ton ticket a été ouvert ! Vérifie tes **messages privés**.`;
  if (interaction) return interaction.editReply({ content: successMsg });
  if (message) return message.reply(successMsg);
}

async function closeTicket(ticket, closedBy, guild) {
  ticket.status = 'closed';
  ticket.closedAt = new Date().toISOString();
  ticket.closedBy = closedBy.tag;
  saveTickets();

  // Prévenir l'utilisateur en MP
  try {
    const user = await client.users.fetch(ticket.userId);
    const closeEmbed = new EmbedBuilder()
      .setTitle('🔒 Ticket fermé')
      .setDescription(
        `Ton ticket sur **${guild.name}** a été fermé par **${closedBy.tag}**.\n\n` +
        `**Merci d'avoir contacté le support !**`
      )
      .setColor(0xED4245)
      .setFooter({ text: guild.name, iconURL: guild.iconURL() })
      .setTimestamp();

    await user.send({ embeds: [closeEmbed] });
  } catch (_) {}

  // Log dans le canal de logs
  if (config.logsChannelId) {
    const logsChannel = guild.channels.cache.get(config.logsChannelId);
    if (logsChannel) {
      const logEmbed = new EmbedBuilder()
        .setTitle('📋 Ticket fermé')
        .addFields(
          { name: 'Utilisateur', value: `<@${ticket.userId}> (${ticket.userTag})`, inline: true },
          { name: 'Fermé par', value: closedBy.tag, inline: true },
          { name: 'Sujet', value: ticket.subject, inline: false },
          { name: 'Ouvert le', value: `<t:${Math.floor(new Date(ticket.openedAt).getTime() / 1000)}:F>`, inline: true },
          { name: 'Fermé le', value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true },
        )
        .setColor(0xED4245)
        .setTimestamp();

      await logsChannel.send({ embeds: [logEmbed] });
    }
  }

  // Supprimer le canal après 5 secondes
  const channel = guild.channels.cache.get(ticket.channelId);
  if (channel) {
    await channel.send('🔒 Ce ticket sera supprimé dans **5 secondes**...');
    setTimeout(() => channel.delete().catch(() => {}), 5000);
  }
}

// ─── RELAIS STAFF → MP ────────────────────────────────────────────────────────
// Quand le staff écrit dans le canal du ticket, on relaie en MP à l'utilisateur
client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const ticket = Object.values(tickets).find(
    (t) => t.channelId === message.channel.id && t.status === 'open'
  );
  if (!ticket) return;

  // Vérifier que c'est un membre du staff
  const isStaff = message.member?.roles.cache.has(config.staffRoleId) ||
    message.member?.permissions.has(PermissionsBitField.Flags.ManageChannels);
  if (!isStaff) return;

  // Relayer en MP
  try {
    const user = await client.users.fetch(ticket.userId);
    const embed = new EmbedBuilder()
      .setAuthor({ name: `Staff — ${message.author.tag}`, iconURL: message.author.displayAvatarURL() })
      .setDescription(message.content || '*[Média sans texte]*')
      .setColor(0x5865F2)
      .setFooter({ text: `Support ${message.guild.name}` })
      .setTimestamp();

    const files = message.attachments.map((a) => a.url);
    await user.send({ embeds: [embed], files });
    await message.react('📨');
  } catch (_) {
    await message.reply({ content: '⚠️ Impossible d\'envoyer le MP à l\'utilisateur.', ephemeral: true });
  }
});

// ─── COMMANDE FERMER EN MP ────────────────────────────────────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (message.channel.type !== ChannelType.DM) return;
  if (message.content !== '!fermer') return;

  const ticket = Object.values(tickets).find(
    (t) => t.userId === message.author.id && t.status === 'open'
  );
  if (!ticket) return message.reply('❌ Tu n\'as pas de ticket ouvert.');

  const guild = client.guilds.cache.get(ticket.guildId);
  if (!guild) return;

  await message.reply('🔒 Fermeture de ton ticket...');
  await closeTicket(ticket, message.author, guild);
});

client.login(config.token);