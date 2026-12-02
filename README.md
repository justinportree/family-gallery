# Gallery

A private, fridge-inspired home for children's art, photographs of creations, and optional voice notes. Browse by date, shuffle the fridge, and make a wallpaper.

![Example gallery with illustrated magnets and synthetic artwork](docs/images/gallery-desktop.png)

The screenshot uses generated example artwork, not family photos. Your new gallery starts empty.

> **Work in progress:** This project has not yet been security-reviewed or publicly released. These instructions are for trying it locally, not for exposing it to the internet.

## Get started

You need [Node.js 24 and npm](https://nodejs.org/) and a terminal (PowerShell on Windows or Terminal on macOS/Linux). Run `node --version` and `npm --version` to check that both are installed. The SQLite dependency may also need the build tools described in its [troubleshooting guide](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/troubleshooting.md).

First clone the repository or download and extract its ZIP from GitHub, then open a terminal **inside the gallery folder**. Once a public repository exists, cloning looks like this (replace the placeholders with its actual URL and folder name):

```sh
git clone REPOSITORY_URL
cd FOLDER_NAME
```

In that folder, run:

```sh
npm install
npm run setup
npm start
```

During setup, choose a gallery name, tagline, and username, or press Enter to use the suggestions. **Save the generated password in a password manager**: it is shown only once. Anyone with the sign-in details can add, change, and remove artwork.

Open [http://127.0.0.1:3200](http://127.0.0.1:3200) on the same computer, sign in, and use **Add a drawing** to add your first image. Leave the terminal open while using the gallery; press `Ctrl+C` there to stop it.

If you used an earlier shareable version, sign in again after updating. Artwork and settings are unaffected.

Setup creates `.env` with a password hash and session secret, not the password itself. Never share or commit `.env`. Setup will not overwrite an existing `.env`. If port 3200 is already in use, set a different `PORT` in `.env`, restart, and use that port in the URL.

### Change your settings

Edit `.env` and restart the app:

- `GALLERY_NAME`: gallery name, up to 40 characters, shown on sign-in, the page, and the animated introduction.
- `GALLERY_TAGLINE`: accompanying phrase, up to 100 characters.
- `GALLERY_HOME_URL`: optional absolute HTTP(S) link for the home button; leave blank to hide it.
- `DATA_DIR`: optional path to the data directory; a relative path is resolved from the directory where you run the app.

If you lose your password, run the following in the gallery folder, save the new password, and replace only the hash after your username and colon in the `.env` value `AUTH_USERS`:

```sh
node -e "const b=require('bcryptjs'),c=require('crypto'),p=c.randomBytes(18).toString('base64url');console.log('New password:',p);console.log('Hash:',b.hashSync(p,12))"
```

Keep the rest of `.env`, especially `SESSION_SECRET`, unchanged. Changing or losing the session secret signs users out.

## Back up and restore

Artwork, audio, metadata, and the database live in the `data` folder by default. If you set `DATA_DIR`, use that directory instead. A backup must include **both** the database and uploads.

1. Stop the gallery with `Ctrl+C`, and stop any other gallery processes using the same data directory. Wait for them to exit before copying; copying a live SQLite database and uploads independently can produce an inconsistent backup.
2. Copy the entire data directory to a private, secure backup location. Also back up `.env` separately and securely if you want to preserve the account and settings. Both can contain sensitive information.
3. To restore, stop all gallery processes again. Preserve a separate backup of the current data and `.env` first; then restore the saved data directory and, if needed, `.env` to their original locations before restarting.

Check that your backup includes the artwork and that you can restore it. Never commit backups, `.env` files, the database, or uploads to Git. If you choose a custom `DATA_DIR` inside the repository, add it to `.gitignore` before using it.

## Sharing and hosting

The default server listens on `127.0.0.1`, so this local setup is available only on the computer running it—not on a phone or the public internet. Sharing the source code does not share your gallery or its contents.

Hosting for other devices needs additional work: HTTPS, an appropriate authentication and access-control setup, trusted proxy configuration, and a security review. `COOKIE_INSECURE=1` is for local HTTP only; remove it when using HTTPS. The optional Cloudflare Access integration requires its own setup and is not yet covered by a general deployment guide. Browsers request fonts from Google Fonts.

## Before publishing

Confirm rights to the code, fonts, and any other assets. Review the complete snapshot for sensitive material and test setup from a clean clone on each supported platform. A dependency lockfile and public-release review are still needed.

## License

Gallery is available under the [MIT License](LICENSE). Third-party dependencies and fonts have their own licenses.
