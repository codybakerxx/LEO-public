# LEO updates itself

Once this is set up, every change pushed to the `main` branch goes online by itself in a minute or two
(GitHub Actions, workflow **Deploy LEO**). No ZIP, no `setup.cmd`, no laptop. The widget updates itself too.

You do three things once, all on your iPhone in Safari. Do them in this order.

## 1. Make a Cloudflare key (about 3 minutes)

1. Open **dash.cloudflare.com** in Safari and sign in with the account you used for `setup.cmd`.
2. Find your **account ID** and copy it into Notes for step 2. It's on the account's home page and on
   **Workers & Pages** (look for **Account ID** and tap **Copy**). It's also the long code of letters and numbers
   right after `dash.cloudflare.com/` in the address bar.
3. Tap the person icon at the top right, then **My Profile**, then **API Tokens**.
   (On the newer layout: **Settings**, then **API tokens**.) Tap **Create Token**.
4. Next to **Edit Cloudflare Workers**, tap **Use template**.
5. Under **Permissions**, tap **+ Add more** and pick **Account**, then **D1**, then **Edit**.
   (LEO's database is D1, and the template leaves it out.)
6. Under **Account Resources**, pick **Include** and your account. Leave **Zone Resources** as it is.
7. Tap **Continue to summary**, then **Create Token**, then **Copy**. Cloudflare shows it only once,
   so paste it into Notes next to the account ID for now.

## 2. Add both to the LEO repo on GitHub (about 2 minutes)

1. Open the **LEO** repo on github.com in Safari and sign in.
   GitHub's phone layout hides **Settings**, so tap **aA** in the address bar, then **Request Desktop Website**.
2. Tap **Settings**, then **Secrets and variables**, then **Actions**, then **New repository secret**.
3. Name: `CLOUDFLARE_API_TOKEN`. Secret: paste the token. Tap **Add secret**.
4. Tap **New repository secret** again. Name: `CLOUDFLARE_ACCOUNT_ID`. Secret: paste the account ID. Tap **Add secret**.
5. Delete the token and ID from Notes.
6. Tell Claude the keys are in, or start it yourself: **Actions**, then **Deploy LEO**, then **Run workflow**.
   A green check means LEO is live with the newest version.

The deploy only adds what's new. It keeps your accounts, notes, photos, passcodes and setup code exactly as
they are, and it never creates or deletes a database. If it can't find LEO's database it stops instead.

## 3. Paste the widget script one last time (each phone, 1 minute)

Do this after step 2's deploy has finished, because the new script needs the new LEO.

1. Open LEO, go to **Settings**, open **Put the LEO widget on your iPhone**, tap **Make my widget script**, then **Copy**.
2. Open **Scriptable**, open the **LEO** script, select all of its text, paste over it, and tap **Done**.
3. Tap the widget's **↻** button, or just wait for its next refresh.

Your partner does the same on their phone, signed in as themselves (each script carries its own read-only key).

From now on the pasted script is a small loader. Each time the widget refreshes it fetches the newest widget
design from your LEO site and keeps the last working copy on the phone, so it still works offline, and a broken
version can't blank the widget. Old full scripts keep working; they just don't get new designs.

## If a deploy fails

GitHub emails you, and the run on the **Actions** tab says which step failed:

- **Check for the Cloudflare keys** shows a warning: a secret is missing or misnamed. Names must match exactly.
- **Find LEO's database**: the account ID points to a different Cloudflare account, or the token lacks D1 Edit.
- **Deploy** with an "Authentication error": make the token again with the template plus D1 Edit (step 1).

`setup.cmd` still works as a backup way to update from a laptop.
