#!/usr/bin/env node
/**
 * Generates the classic XML add-in manifest.
 *
 * The host must be an HTTPS origin that Outlook can reach; Vercel provides it
 * automatically via VERCEL_PROJECT_PRODUCTION_URL, or pass PUBLIC_HOST / --host.
 * The generated file is gitignored on purpose: the same manifest is regenerated
 * per deployment so the URLs can never point at the wrong place.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const argHost = process.argv.find((arg) => arg.startsWith("--host="))?.slice("--host=".length);
const productionUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const rawHost = argHost || process.env.PUBLIC_HOST || (productionUrl ? `https://${productionUrl}` : "https://localhost:3000");
const host = rawHost.replace(/\/+$/, "");
const isLocal = /localhost|127\.0\.0\.1/.test(host);

// Stable add-in identity. Changing this creates a different add-in for Outlook.
const ADDIN_ID = "8f3c1b52-7d4e-4a3c-9b21-5c7d0e6a2f13";

const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp
  xmlns="http://schemas.microsoft.com/office/appforoffice/1.1"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0"
  xmlns:mailappor="http://schemas.microsoft.com/office/mailappversionoverrides/1.0"
  xsi:type="MailApp">

  <Id>${ADDIN_ID}</Id>
  <Version>0.1.0.0</Version>
  <ProviderName>MailPet</ProviderName>
  <DefaultLocale>zh-CN</DefaultLocale>

  <DisplayName DefaultValue="MailPet 邮件桌宠" />
  <Description DefaultValue="在 Outlook 里陪你处理邮件的桌宠：读出需要你做的事、标出原文依据、等你确认后才建待办。" />

  <IconUrl DefaultValue="${host}/icons/icon-80.png" />
  <HighResolutionIconUrl DefaultValue="${host}/icons/icon-128.png" />
  <SupportUrl DefaultValue="${host}/" />

  <AppDomains>
    <AppDomain>${host}</AppDomain>
  </AppDomains>

  <Hosts>
    <Host Name="Mailbox" />
  </Hosts>

  <Requirements>
    <Sets>
      <!-- body.getAsync needs Mailbox 1.3; ItemChanged (1.5) is feature-detected at runtime. -->
      <Set Name="Mailbox" MinVersion="1.3" />
    </Sets>
  </Requirements>

  <FormSettings>
    <Form xsi:type="ItemRead">
      <DesktopSettings>
        <SourceLocation DefaultValue="${host}/index.html" />
        <RequestedHeight>520</RequestedHeight>
      </DesktopSettings>
    </Form>
  </FormSettings>

  <Permissions>ReadItem</Permissions>

  <Rule xsi:type="RuleCollection" Mode="Or">
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Read" />
  </Rule>

  <DisableEntityHighlighting>false</DisableEntityHighlighting>

  <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides" xsi:type="VersionOverridesV1_0">
    <Requirements>
      <bt:Sets DefaultMinVersion="1.3">
        <bt:Set Name="Mailbox" />
      </bt:Sets>
    </Requirements>
    <Hosts>
      <Host xsi:type="MailHost">
        <DesktopFormFactor>
          <FunctionFile resid="Commands.Url" />
          <ExtensionPoint xsi:type="MessageReadCommandSurface">
            <OfficeTab id="TabDefault">
              <Group id="MailPet.Group">
                <Label resid="Group.Label" />
                <Control xsi:type="Button" id="MailPet.TaskpaneButton">
                  <Label resid="TaskpaneButton.Label" />
                  <Supertip>
                    <Title resid="TaskpaneButton.Label" />
                    <Description resid="TaskpaneButton.Tooltip" />
                  </Supertip>
                  <Icon>
                    <bt:Image size="16" resid="Icon.16" />
                    <bt:Image size="32" resid="Icon.32" />
                    <bt:Image size="80" resid="Icon.80" />
                  </Icon>
                  <Action xsi:type="ShowTaskpane">
                    <TaskpaneId>MailPet.Taskpane</TaskpaneId>
                    <SourceLocation resid="Taskpane.Url" />
                  </Action>
                </Control>
              </Group>
            </OfficeTab>
          </ExtensionPoint>
        </DesktopFormFactor>
      </Host>
    </Hosts>
    <Resources>
      <bt:Images>
        <bt:Image id="Icon.16" DefaultValue="${host}/icons/icon-16.png" />
        <bt:Image id="Icon.32" DefaultValue="${host}/icons/icon-32.png" />
        <bt:Image id="Icon.80" DefaultValue="${host}/icons/icon-80.png" />
      </bt:Images>
      <bt:Urls>
        <bt:Url id="Commands.Url" DefaultValue="${host}/commands.html" />
        <bt:Url id="Taskpane.Url" DefaultValue="${host}/index.html" />
      </bt:Urls>
      <bt:ShortStrings>
        <bt:String id="Group.Label" DefaultValue="MailPet" />
        <bt:String id="TaskpaneButton.Label" DefaultValue="MailPet" />
      </bt:ShortStrings>
      <bt:LongStrings>
        <bt:String id="TaskpaneButton.Tooltip" DefaultValue="打开 MailPet，读出这封邮件里需要你做的事" />
      </bt:LongStrings>
    </Resources>
  </VersionOverrides>
</OfficeApp>
`;

mkdirSync(path.join(root, "public"), { recursive: true });
const target = path.join(root, "public", "manifest.xml");
writeFileSync(target, manifest, "utf8");
for (const scheme of ["https://localhost:3000"]) {
  if (isLocal || !productionUrl) {
    writeFileSync(path.join(root, "public", "manifest.dev.xml"), manifest.split(host).join(scheme), "utf8");
    break;
  }
}
console.log(`[manifest] ${path.relative(root, target)} → ${host}`);
