# Kerberoasting Detection: What Actually Works

**By** Jordan Lee, C|EH, Senior SOC Instructor · **Reviewed by** Priya Nair, C|PENT · **Last updated:** 2026-12-01

Kerberoasting detection works best when you watch for unusual Kerberos service ticket requests, especially Windows event 4769 with RC4 encryption, from accounts that rarely request them. Pair that signal with strong service account passwords and a honey account, and attackers lose their quiet path to domain credentials.

## Key takeaways

- Event 4769 with encryption type 0x17 is the highest-value signal for Kerberoasting detection (Microsoft, 2025).
- Group Managed Service Accounts remove the weak passwords attackers crack offline (Microsoft, 2024).
- A honey service account turns one ticket request into a high-confidence alert.

## Table of contents

1. How does Kerberoasting work?
2. Which signals matter most?
3. What to do next

## How does Kerberoasting work?

Kerberoasting lets any domain user request service tickets and crack them offline. The attack maps to MITRE ATT&CK technique T1558.003 (MITRE, 2025). Because the traffic looks like normal Kerberos use, lockout policies never fire.

An attacker first lists accounts with a service principal name. Then the attacker requests tickets for them. Short. Quiet. Effective, unless you look in the right place.

| Step | What the attacker does | What you can see |
|---|---|---|
| Enumerate | LDAP query for SPNs | LDAP logs |
| Request | TGS requests for each SPN | Event 4769 |
| Crack | Offline password guessing | Nothing |

## Which signals matter most?

The strongest signal is a burst of event 4769 records with encryption type 0x17 from one account. Microsoft documents the event fields defenders should filter on (Microsoft, 2025). Most environments use AES now, so RC4 requests stand out.

## What most guides get wrong

Most guides stop at "enable logging." Logging without a baseline floods analysts. Start with a honey account so the first alert is already high confidence.

## What to do next

- Move service accounts to gMSA where you can.
- Alert on 4769 with 0x17 from non-service hosts.
- Deploy one honey SPN and test the alert monthly.
- Explore Certifications that build these detection skills.

## Frequently asked questions

### Is Kerberoasting detection possible without a SIEM?

Yes. You can filter event 4769 on domain controllers with built-in tools. A SIEM makes correlation easier but is not required.

### Does AES stop Kerberoasting?

AES makes cracking slower but does not stop the request. Strong passwords still matter most.

### What is a honey SPN?

It is a fake service account nobody should use. Any ticket request for it is suspicious.

## References

- Microsoft. (2025). *4769(S, F): A Kerberos service ticket was requested*. https://learn.microsoft.com/windows/security/threat-protection/auditing/event-4769
- Microsoft. (2024). *Group Managed Service Accounts overview*. https://learn.microsoft.com/windows-server/security/group-managed-service-accounts/group-managed-service-accounts-overview
- MITRE. (2025). *Steal or Forge Kerberos Tickets: Kerberoasting (T1558.003)*. https://attack.mitre.org/techniques/T1558/003/
