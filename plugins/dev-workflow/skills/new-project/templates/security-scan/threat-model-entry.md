<!-- Template for /dev-workflow:new-project (security-scan step, with the threat-model step). Add the row to the
     threat model's Summary table and the section to its findings, numbered after the last TM entry; fill every {{…}}
     and drop this comment. Mark it pending merge while the setup PR is open. -->

| [{{TM-N}}](#{{tm-n}}-the-pr-security-scan-holds-a-subscription-token-and-judges-its-own-result) | The PR security scan holds a subscription token that injected text could try to reach, and the scan agent writes the stamp the verdict reads | Tampering, Information disclosure | Low | Design, accepted (ADR {{SCAN_ADR}}) |

### {{TM-N}}: The PR security scan holds a subscription token and judges its own result

- **Severity:** Low. **STRIDE:** Tampering, Information disclosure. **Basis:** design of the security-scan gate (ADR {{SCAN_ADR}}); {{not yet observed in a run | observed in the run of PR N}}.
- **Evidence:** `.github/workflows/security-scan.yml` passes the repository secret `CLAUDE_CODE_OAUTH_TOKEN` to `anthropics/claude-code-action`, which runs the Claude Security scan with Bash and Write over the pull request's checkout. The verdict reads the revision stamp the scan writes. The workflow file comes from the pull request (`pull_request` trigger).
- **Scenario:** text in a pull request (including third-party text the pull request vendors, such as upstream skill files) steers the scan agent to write a clean stamp, or to read the token and send it out over the runner's open network; a pull request edits the workflow to skip the scan; any branch's workflow can read the token, which is a repository secret.
- **What stands:** only pull requests from branches of this repository get the token, so it needs push access; the token can only make model requests on the owner's account; the decision program and path list come from the base commit, and a report already in the checkout is refused; `claude-code-action` restores Claude configuration from the base branch and resets `GITHUB_ENV` and `GITHUB_PATH` after the session; the scan step turns on the action's environment scrub and bubblewrap isolation and denies Claude's file tools `/proc`, so the agent's commands and reads do not reach the token. The three reviews still run before every merge.
- **Residual:** the runner user has sudo and open egress, so a scan steered far enough may still find a way to the token or forge a result; isolation narrows that, it does not close it.
- **Treatment:** accepted with the gate. Revoke the token in the Claude account settings if it may have leaked, and renew it (`docs/maintaining.md`). If the owner gets an API account, move to the plugin's own sandboxed action.
