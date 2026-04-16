create a vscode extension to monitor limits of my multiple anthoric claude accounts. implement a screen to show daily and weekly limits of multiple different accounts. if availalble, use official api of antropic to fetch this information. if not thern connect using an embedded browser, automatically authenticate and navigate to usage page in settings and fetch limit information from this interface. store fetched data in a lopcla json file as db. let user to add and configure different accounts. also let user to define email and password/token, smtp/imap configs of  each email accounts so that system can autmatically find recently send magic link email from anthropic to be ble to login if needed. add script to package vscode and run on local for testing. keep interface modern and userfriendly. start by populating planning and populate claude.md file about all specs and technical architecture then implement the solution. also auto create and log each prompts that i submit to you in a prompts.md. add this rule to claude.md to remember on each run.


add claudeignore.md file based on techstack of this project.
add readme.md file based on scope anbd tech stack of this project.

----------------------------------------------------------------------------------------------------------------------------------------------------------------
highlight current account used by "claude code's vscode extension".
add buttons next to each accouns in dashboard => "switch to" to switch to selected account of "claude code's vscode extension".
after authnetication also fetch and show plan of the account (free, pro, max, team etc.) with renewal date, show remainign days to reneval.
----------------------------------------------------------------------------------------------------------------------------------------------------------------
add dublicate button to accounts.
add "refresh all" button to dashboard.
also fetch and show when and howmany hours later each limit will reset.
notify user when new limits are available.
show small progress bar showing limits and remaing time to availability for new limits in vscode.

------------------------------------------------
reactor this extension to use react as a framework and refactor all code to completely switch to react.
------------------------------------------------