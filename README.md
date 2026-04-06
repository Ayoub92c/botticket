# 🎫 Bot Discord — Système de Tickets par MP

Un bot Discord qui gère des tickets entièrement via **messages privés**.
Le membre écrit en MP, le staff répond depuis un canal dédié, et vice versa.

---

## ⚙️ Installation

```bash
npm install
```

## 🔧 Configuration

Edite `config.json` :

| Champ | Description |
|-------|-------------|
| `token` | Token de ton bot (Discord Developer Portal) |
| `staffRoleId` | ID du rôle staff qui gère les tickets |
| `categoryId` | ID de la catégorie où créer les canaux de tickets |
| `logsChannelId` | ID du canal pour les logs de fermeture |
| `serverName` | Nom affiché dans les embeds |

## ▶️ Lancement

```bash
node index.js
# ou
npm start
```

---

## 📋 Commandes

### Membres
| Commande | Description |
|----------|-------------|
| `!ticket [sujet]` | Ouvre un ticket (depuis le serveur) |
| `!fermer` | Ferme son ticket (depuis les MPs) |
| Répondre en MP | Envoie un message au staff |

### Staff / Admin
| Commande | Description |
|----------|-------------|
| `!setup` | Envoie le panel avec bouton (admin uniquement) |
| `!close` | Ferme le ticket depuis le canal |
| `!tickets` | Liste les tickets ouverts |
| Répondre dans le canal | Envoie un MP au membre |

---

## 🔄 Flux du système

```
Membre clique "Ouvrir un ticket"
        ↓
  Canal créé (visible staff seulement)
        ↓
  MP envoyé au membre avec instructions
        ↓
  Membre répond en MP → Message relayé dans le canal
        ↓
  Staff répond dans le canal → MP relayé au membre
        ↓
  Staff ou membre ferme le ticket
        ↓
  Canal supprimé + log enregistré + MP de confirmation
```

---

## 🔐 Permissions requises pour le bot

- `View Channels`
- `Send Messages`
- `Manage Channels`
- `Embed Links`
- `Read Message History`
- `Add Reactions`

Active aussi : **Server Members Intent** et **Message Content Intent** dans le portail développeur.
