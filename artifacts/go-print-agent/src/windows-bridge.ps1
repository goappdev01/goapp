$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
function Read-PrintXml($stream) {
 $settings=[Xml.XmlReaderSettings]::new(); $settings.DtdProcessing=[Xml.DtdProcessing]::Prohibit; $settings.XmlResolver=$null
 $reader=[Xml.XmlReader]::Create($stream,$settings); $doc=[Xml.XmlDocument]::new(); $doc.XmlResolver=$null
 try {$doc.Load($reader)} finally {$reader.Dispose()}
 return ,$doc
}
function Bin-Options($doc) {
 $result=@()
 foreach($feature in $doc.SelectNodes("//*[local-name()='Feature']")) {
  $featureName=([string]$feature.GetAttribute('name') -split ':')[-1]
  if($featureName -notin @('JobInputBin','DocumentInputBin','PageInputBin')) {continue}
  foreach($option in $feature.SelectNodes("./*[local-name()='Option']")) {
   $parts=[string]$option.GetAttribute('name') -split ':'; $local=$parts[-1]
   $ns=if($parts.Count -gt 1){$option.GetNamespaceOfPrefix($parts[0])}else{$option.GetNamespaceOfPrefix('')}
   $display=$option.SelectSingleNode("./*[local-name()='Property' and contains(@name,'DisplayName')]/*[local-name()='Value']")
   $result+= [pscustomobject]@{id=($featureName+'|'+$ns+'|'+$local);name=$(if($display){$display.InnerText}else{$local})}
  }
 }
 return $result
}
function Ticket-BinId($doc,$featureName) {
 foreach($f in $doc.SelectNodes("//*[local-name()='Feature']")) {
  if((([string]$f.GetAttribute('name') -split ':')[-1]) -ne $featureName){continue}
  $o=$f.SelectSingleNode("./*[local-name()='Option']");if(!$o){continue}
  $parts=[string]$o.GetAttribute('name') -split ':'; $ns=if($parts.Count -gt 1){$o.GetNamespaceOfPrefix($parts[0])}else{$o.GetNamespaceOfPrefix('')}
  return $featureName+'|'+$ns+'|'+$parts[-1]
 }
 return ''
}
function Imageable-Rect($cap,$width,$height) {
 $a=$cap.PageImageableArea;if(!$a){return $null}
 $x=[Math]::Round($a.OriginWidth*25.4/96,4);$y=[Math]::Round($a.OriginHeight*25.4/96,4);$w=[Math]::Round($a.ExtentWidth*25.4/96,4);$h=[Math]::Round($a.ExtentHeight*25.4/96,4)
 if($x -lt 0 -or $y -lt 0 -or $w -le 0 -or $h -le 0 -or $x+$w -gt $width+0.05 -or $y+$h -gt $height+0.05){return $null}
 return [pscustomobject]@{x=$x;y=$y;width=$w;height=$h}
}
try {
 $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
 Add-Type -AssemblyName System.Printing
 Add-Type -AssemblyName ReachFramework
 $server = [System.Printing.LocalPrintServer]::new()
 if ($request.operation -eq 'discover') {
  $queues = @($server.GetPrintQueues([System.Printing.EnumeratedPrintQueueTypes[]]@('Local','Connections')) | ForEach-Object {
   $queue=$_; $formats=@();$colors=@();$sides=@();$media=@();$orientations=@();$bins=@();$max=$null;$errorCode=$null
   try {
    $queue.Refresh();$cap=$queue.GetPrintCapabilities()
    $formats=@($cap.PageMediaSizeCapability | ForEach-Object {
     $goSize=$_;$goWidth=if($null -ne $_.Width){[Math]::Round($_.Width*25.4/96,4)}else{$null};$goHeight=if($null -ne $_.Height){[Math]::Round($_.Height*25.4/96,4)}else{$null};$goAreas=@{portrait=$null;landscape=$null}
     if($goWidth -and $goHeight){foreach($goOrientation in @('Portrait','Landscape')){try{
      $goTicket=[System.Printing.PrintTicket]::new();$goTicket.PageMediaSize=$goSize;$goTicket.PageOrientation=[Enum]::Parse([System.Printing.PageOrientation],$goOrientation)
      $goEffective=$queue.MergeAndValidatePrintTicket($queue.DefaultPrintTicket,$goTicket).ValidatedPrintTicket
      if($goEffective.PageMediaSize.PageMediaSizeName -ne $goSize.PageMediaSizeName -or $goEffective.PageOrientation.ToString() -ne $goOrientation){continue}
      $goOrientedWidth=if($goOrientation -eq 'Landscape'){$goHeight}else{$goWidth};$goOrientedHeight=if($goOrientation -eq 'Landscape'){$goWidth}else{$goHeight}
      $goAreas[$goOrientation.ToLowerInvariant()]=Imageable-Rect ($queue.GetPrintCapabilities($goEffective)) $goOrientedWidth $goOrientedHeight
     }catch{}}}
     [pscustomobject]@{driver_id=$goSize.PageMediaSizeName.ToString();width_mm=$goWidth;height_mm=$goHeight;imageable=[pscustomobject]$goAreas}
    })
    $colors=@($cap.OutputColorCapability|ForEach-Object {$_.ToString()});$sides=@($cap.DuplexingCapability|ForEach-Object {$_.ToString()})
    $media=@($cap.PageMediaTypeCapability|ForEach-Object {$_.ToString()});$orientations=@($cap.PageOrientationCapability|ForEach-Object {$_.ToString()})
    $bins=@(Bin-Options (Read-PrintXml $queue.GetPrintCapabilitiesAsXml()));$max=$cap.MaxCopyCount
   }catch {$errorCode='DRIVER_CAPABILITIES_UNAVAILABLE'}
   $connection=[string]$queue.QueuePort.Name
   $kind=if($connection -match '^USB'){'usb'}elseif($connection -match '^(IP_|WSD|TCP|\\)' -or [string]$queue.FullName -match '^\\'){'network'}elseif($connection){'other'}else{'unknown'}
   [pscustomobject]@{name=$queue.Name;queue=$queue.Name;model=[string]$queue.QueueDriver.Name;connection=$connection;connection_kind=$kind;status=[string]$queue.QueueStatus;online=$(if($queue.IsOffline){$false}else{$null});formats=$formats;colors=$colors;sides=$sides;orientations=$orientations;media=$media;bins=$bins;max_copies=$max;error=$errorCode}
  })
  [Console]::Out.Write((ConvertTo-Json -InputObject $queues -Depth 12 -Compress));exit 0
 }
 $payload=$request.payload
 if($request.operation -eq 'status') {
  $queue=$server.GetPrintQueue([string]$payload.queue)
  try {$job=$queue.GetJob([int]$payload.spool_id);$job.Refresh()}catch{[Console]::Out.Write('{"state":"missing"}');exit 0}
  $state='enqueued'
  if($job.IsInError -or $job.IsBlocked -or $job.IsPaperOut -or $job.IsOffline -or $job.IsDeleted){$state='error'}
  elseif($job.IsCompleted -or $job.IsPrinted){$state='completed'}elseif($job.IsPrinting -or $job.IsSpooling){$state='processing'}
  [Console]::Out.Write((ConvertTo-Json @{state=$state} -Compress));exit 0
 }
 if($request.operation -notin @('validate','spool')){throw 'INVALID_WINDOWS_OPERATION'}
 $job=$payload.job;$queue=$server.GetPrintQueue([string]$job.queue);$queue.Refresh()
 if($queue.IsOffline){throw 'PRINTER_OFFLINE'}
 $cap=$queue.GetPrintCapabilities()
 $sizeId=[string]$payload.driver_size.driver_id
 if(!$sizeId) {$sizeId=@{A4='ISOA4';A3='ISOA3'}[[string]$job.options.paper_size]}
 $sizes=@($cap.PageMediaSizeCapability|Where-Object {$_.PageMediaSizeName.ToString() -eq $sizeId})
 if($payload.driver_size) {$sizes=@($sizes|Where-Object {[Math]::Abs($_.Width*25.4/96-[double]$payload.driver_size.width_mm) -lt 0.1 -and [Math]::Abs($_.Height*25.4/96-[double]$payload.driver_size.height_mm) -lt 0.1})}
 if($sizes.Count -ne 1){throw 'SIZE_DRIVER_MAPPING_REQUIRED'}
 $size=$sizes[0]
 $color=if($job.options.color_mode -eq 'color'){[System.Printing.OutputColor]::Color}else{[System.Printing.OutputColor]::Monochrome}
 $sides=if($job.options.sides -eq 'single'){[System.Printing.Duplexing]::OneSided}elseif($job.options.duplex_binding -eq 'short_edge'){[System.Printing.Duplexing]::TwoSidedShortEdge}else{[System.Printing.Duplexing]::TwoSidedLongEdge}
 $orientation=if($job.options.orientation -eq 'landscape'){[System.Printing.PageOrientation]::Landscape}else{[System.Printing.PageOrientation]::Portrait}
 $media=[Enum]::Parse([System.Printing.PageMediaType],[string]$payload.driver_media_type)
 # A stock declaration does not certify support for a specific g/m2.
 if($null -ne $job.options.grammage){throw 'GRAMMAGE_DRIVER_UNCONFIRMED'}
 if($color -notin $cap.OutputColorCapability -or $sides -notin $cap.DuplexingCapability -or $media -notin $cap.PageMediaTypeCapability -or $orientation -notin $cap.PageOrientationCapability){throw 'PRINTER_DRIVER_REJECTED'}
 if($null -eq $cap.MaxCopyCount -or [int]$job.copies -lt 1 -or [int]$job.copies -gt $cap.MaxCopyCount){throw 'COPY_LIMIT_EXCEEDED'}
 $ticket=[System.Printing.PrintTicket]::new();$ticket.PageMediaSize=$size
 $ticket.OutputColor=$color;$ticket.Duplexing=$sides;$ticket.PageMediaType=$media;$ticket.CopyCount=[int]$job.copies;$ticket.PageOrientation=$orientation
 if($job.paper_result){$ticket.PageScalingFactor=100;$ticket.PagesPerSheet=1}
 if($job.tray_id) {
  $bins=@(Bin-Options (Read-PrintXml $queue.GetPrintCapabilitiesAsXml()))
  if([string]$job.tray_id -notin $bins.id){throw 'TRAY_DRIVER_UNCONFIRMED'}
  $parts=[string]$job.tray_id -split '\|';if($parts.Count -ne 3){throw 'TRAY_DRIVER_UNCONFIRMED'}
  $xml=Read-PrintXml $ticket.GetXmlStream();$root=$xml.DocumentElement
  $root.SetAttribute('xmlns:goBin',$parts[1]);$root.SetAttribute('xmlns:psk','http://schemas.microsoft.com/windows/2003/08/printing/printschemakeywords')
  $feature=$xml.CreateElement('psf','Feature',$root.NamespaceURI);$feature.SetAttribute('name',('psk:'+$parts[0]))
  $option=$xml.CreateElement('psf','Option',$root.NamespaceURI);$option.SetAttribute('name',('goBin:'+$parts[2]));[void]$feature.AppendChild($option);[void]$root.AppendChild($feature)
  $stream=[IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($xml.OuterXml));$ticket=[System.Printing.PrintTicket]::new($stream);$stream.Dispose()
 }
 $effective=$queue.MergeAndValidatePrintTicket($queue.DefaultPrintTicket,$ticket).ValidatedPrintTicket
 if($effective.PageMediaSize.PageMediaSizeName -ne $size.PageMediaSizeName -or [Math]::Abs($effective.PageMediaSize.Width-$size.Width) -gt 0.1 -or [Math]::Abs($effective.PageMediaSize.Height-$size.Height) -gt 0.1 -or $effective.OutputColor -ne $color -or $effective.Duplexing -ne $sides -or $effective.PageMediaType -ne $media -or $effective.CopyCount -ne [int]$job.copies -or $effective.PageOrientation -ne $orientation){throw 'PRINTER_DRIVER_CHANGED_PARAMETERS'}
 if($job.tray_id -and (Ticket-BinId (Read-PrintXml $effective.GetXmlStream()) (([string]$job.tray_id -split '\|')[0])) -ne [string]$job.tray_id){throw 'PRINTER_DRIVER_CHANGED_TRAY'}
 if($job.paper_result){
  if($effective.PageScalingFactor -ne 100 -or $effective.PagesPerSheet -ne 1){throw 'PRINTER_DRIVER_CHANGED_LAYOUT'}
  $goWidth=if($orientation -eq [System.Printing.PageOrientation]::Landscape){$size.Height*25.4/96}else{$size.Width*25.4/96};$goHeight=if($orientation -eq [System.Printing.PageOrientation]::Landscape){$size.Width*25.4/96}else{$size.Height*25.4/96}
  if([Math]::Abs($goWidth-[double]$job.paper_result.width_mm) -gt .1 -or [Math]::Abs($goHeight-[double]$job.paper_result.height_mm) -gt .1){throw 'PRINTER_DRIVER_CHANGED_LAYOUT'}
  $goArea=Imageable-Rect ($queue.GetPrintCapabilities($effective)) $goWidth $goHeight;$goApproved=$job.paper_result.imageable
  if(!$goArea -or !$goApproved -or $goArea.x -gt [double]$goApproved.x+.1 -or $goArea.y -gt [double]$goApproved.y+.1 -or $goArea.x+$goArea.width -lt [double]$goApproved.x+[double]$goApproved.width-.1 -or $goArea.y+$goArea.height -lt [double]$goApproved.y+[double]$goApproved.height-.1){throw 'PRINTER_PRINTABLE_AREA_CHANGED'}
 }
 if($request.operation -eq 'validate'){[Console]::Out.Write('{"compatible":true}');exit 0}
 if($payload.physical_authorised -ne $true -or $job.authorization -ne 'validated'){throw 'PHYSICAL_PRINTING_NOT_AUTHORISED'}
 if(![IO.Path]::IsPathRooted([string]$payload.xps_path) -or [IO.Path]::GetExtension([string]$payload.xps_path) -ne '.xps'){throw 'INVALID_RENDERED_DOCUMENT'}
 $spooled=$queue.AddJob(('GO-'+[string]$job.job_id),[string]$payload.xps_path,$false,$effective)
 [Console]::Out.Write((ConvertTo-Json @{spool_id=$spooled.JobIdentifier} -Compress))
}catch {
 $code=$_.Exception.Message;if($code -notmatch '^[A-Z_]+$'){$code='WINDOWS_QUEUE_ERROR'}
 [Console]::Error.Write($code);exit 1
}
