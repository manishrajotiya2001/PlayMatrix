# PlayMatrix original Git history

The [Git bundle](PlayMatrix-v23.bundle) contains the original main branch up to PlayMatrix v23, including all 23 source commits. The latest original commit is `4d92b528294a41a982d3ace6fc16f28cd2e83a38`.

Open the bundle above, download the raw file, and run the following in its folder.

```bash
git clone PlayMatrix-v23.bundle PlayMatrix-original
git -C PlayMatrix-original fsck --full
git -C PlayMatrix-original rev-list --count HEAD
git -C PlayMatrix-original rev-parse HEAD
```

The last two commands should show 23 and the original commit ID above. Use the [main branch](https://github.com/manishrajotiya2001/PlayMatrix/tree/main) for day-to-day development.
