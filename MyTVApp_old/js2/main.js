var wdtimer=null,glSec=0,video=null,dns_num=0,dns_url='',old_select=0,old_p=0,old_url="",select=0,count=0,pstream=false;Password="",avideo="",margin=0,pmode="",handler="menu",prev={},version="",inftimer=null, sQual=[1080,720,480,360,240],
sPlayer = {"tizen":"Tizen _FPpleer_","download":"_FPVstroenniy_ _FPpleer_","manual":"System media player...","vimu":"Vimu player","ifrhtml5":"Iframe HTML5 _FPpleer_","html5":"HTML5 _FPpleer_","media":"_FPMedia_ _FPpleer_","ext":"_FPVneshniy_ _FPpleer_","exthtml5":"_FPVneshniy_ HTML5 _FPpleer_","extmedia":"_FPVneshniy_ _FPMedia_ _FPpleer_","jw":"JW Player 8.20.1"},
sIconPlayer={"tizen":"tizen.png","download":"vstrpleer.png","manual":"media.png","vimu":"media.png","ifrhtml5":"ifrhtml5.png","html5":"html5.png","media":"media.png","ext":"","exthtml5":"","extmedia":"","jw":"jw.png"};


var a=[],stat=b="",prevlite={},server2="",loadgetlisttimer=null, sNext=["","_FPPosledovatelno_","_FPPovtoryat_ _FPodin_","_FPPovtoryat_ _FPvse_","_FPOtkl_"];
var fons=[];
var col="#EEEEEE|#FFFFCC|#FFFF99|#FFFF66|#FFFF33|#FFFF00|#CCCC00|#FFCC66|#FFCC00|#FFCC33|#CC9900|#CC9933|#996600|#FF9900|#FF9933|#CC9966|#CC6600|#996633|#663300|#FFCC99|#FF9966|#FF6600|#CC6633|#993300|#660000|#FF6633|#CC3300|#FF3300|#FF0000|#CC0000|#990000|#FFCCCC|#FF9999|#FF6666|#FF3333|#FF0033|#CC0033|#CC9999|#CC6666|#CC3333|#993333|#990033|#330000|#FF6699|#FF3366|#FF0066|#CC3366|#996666|#663333|#FF99CC|#FF3399|#FF0099|#CC0066|#993366|#660033|#FF66CC|#FF00CC|#FF33CC|#CC6699|#CC0099|#990066|#FFCCFF|#FF99FF|#FF66FF|#FF33FF|#FF00FF|#CC3399|#CC99CC|#CC66CC|#CC00CC|#CC33CC|#990099|#993399|#CC66FF|#CC33FF|#CC00FF|#9900CC|#996699|#660066|#CC99FF|#9933CC|#9933FF|#9900FF|#660099|#663366|#9966CC|#9966FF|#6600CC|#6633CC|#663399|#330033|#CCCCFF|#9999FF|#6633FF|#6600FF|#330099|#330066|#9999CC|#6666FF|#6666CC|#666699|#333399|#333366|#3333FF|#3300FF|#3300CC|#3333CC|#000099|#000066|#6699FF|#3366FF|#0000FF|#0000CC|#0033CC|#000033|#0066FF|#0066CC|#3366CC|#0033FF|#003399|#003366|#99CCFF|#3399FF|#0099FF|#6699CC|#336699|#006699|#66CCFF|#33CCFF|#00CCFF|#3399CC|#0099CC|#003333|#99CCCC|#66CCCC|#339999|#669999|#006666|#336666|#CCFFFF|#99FFFF|#66FFFF|#33FFFF|#00FFFF|#00CCCC|#99FFCC|#66FFCC|#33FFCC|#00FFCC|#33CCCC|#009999|#66CC99|#33CC99|#00CC99|#339966|#009966|#006633|#66FF99|#33FF99|#00FF99|#33CC66|#00CC66|#009933|#99FF99|#66FF66|#33FF66|#00FF66|#339933|#006600|#CCFFCC|#99CC99|#66CC66|#669966|#336633|#003300|#33FF33|#00FF33|#00FF00|#00CC00|#33CC33|#00CC33|#66FF00|#66FF33|#33FF00|#33CC00|#339900|#009900|#CCFF99|#99FF66|#66CC00|#66CC33|#669933|#336600|#99FF00|#99FF33|#99CC66|#99CC00|#99CC33|#669900|#CCFF66|#CCFF00|#CCFF33|#CCCC99|#666633|#333300|#CCCC66|#CCCC33|#999966|#999933|#999900|#666600|#FFFFFF|#CCCCCC|#999999|#666666|#333333|#000000";
var f_cols=col.split("|");
var f_font="LG Display|Calibri|Arial|Times New Roman|Courier New|Georgia|Trebuchet MS".split("|");
var FileObj={},startX=9,minimize=false,oldselect=0;
var vk_cmd,vk_offset,vk_audio_pl=[],vk_audio_sel=0,vk_audioplayer=false;
var iptv_retry=0,is_iptv=0,epg_select=-5,epg_channels=[],epg_arr={},epg_src="",epg_src2="",epg_last=0,epg_tl="",epg_tx="",epg_ch=null,epg_region="",epg_timer=null,title_pad=0,epg_fs=22;
var localServ="192.168.1.82",info_mode=0,plmini_on=false,ordered=null,plmini_timer,plmini_canplay=true,nv_reload=true,remote_version=0;
var tscreen="main",tgame="",payd={};
var chGroup=[],chGroupSel=0,cmdReload=false,spider_stat="";
var aborted=false,templic=0;
var baseurl={};
var rek_num=0,rek_played=0,country="",apijsUrl="",apijsSend=0,whitestripes=0,device_id="",device_token="",client_id="";
var epg_time=0,supportWebOS=false,zstorage={},seSt=[],stSend=null;
var historyObj=[],enteresObj=[];
ch_height=37;
ch_padding=4;
ch_size=29;
if(typeof ttmac=="undefined") var ttmac=false;
var tmac=";lg3166589601;lg1539962599;309c23abaf66;641cb0dc4145;b8347510748e;pc1539962447;f46d04148b88;001a791e43d4;84119e2bd1bc;9e411ecc394acbbe;ph1539962159;525400123456";
title_size=29;
var sidB=0,sidW=35;
tpadding=1,rek_last=0,rek_q=0,rek_n=0;rek_interval=2*3600*1000;
var vk_repeat=false,vk_visual=0,backtimer;
var selIconstart=false,server_load,vr=0,fonLen;
var exAll=exPl=exPlV=["html5","media"];
var oID="",yfirst=true,allTimes={},userGrid=null;

countries=["Другие","Украина","Россия","Казахстан","Беларусь"];

var psize=0;
var dnsconfirmmode=0,dnsconfirmx=1;
var iframeExit=0,fullBody=false,numBack=0,numBack2=-1,screensavertimer=-1,isScreensaver=false;

var indload=0,supportStorage=true;
var blocked_ch="";
var blocked_epg=""
/*setTimeout("loadblocked();",1500);*/

if(typeof curWidget!="object"){
	curWidget={};
}

if (window.top !== window.window) {
	  window.top.location = window.location.href;
	}


var plaginAudio,plaginNavi,naviFirm,plaginTVMW;

function addscript(u){
	var script   = document.createElement('script');
	script.type  = 'text/javascript';
	script.async = true;
	script.src   = u;
	script.onload =function(){};
	document.getElementsByTagName('head')[0].appendChild(script);
}


function fp(text){
	s=text;
	if(text.indexOf("_FP")>-1){
		var regexp = new RegExp("_FP(.*?)_","g");			
		while ((ch=regexp.exec(text)) != null){
			if(typeof _lang[Main.GL["lang"]][ch[1]]=='undefined') _lang[Main.GL["lang"]][ch[1]]=ch[1];
			s=s.replace("_FP"+ch[1]+"_", _lang[Main.GL["lang"]][ch[1]]);
		}
	}
	return s;
}
function $_inner(id,text,text2){
	try{
		if(typeof id=="object") var bid=id;
		else bid=$_(id);
		if(!bid) {
			console.trace();
			console.log("_inner null id "+id);
			return;
		}
		if(typeof text == "undefined"||text==null) text="";
		else text=text.toString();
		if(typeof Main.GL == "undefined") {
			var l=Main.readFileC("lang");
			
			if(l!=""&typeof _lang[l]!="undefined") Main.GL={"lang":l};
			else Main.GL={"lang":"ru"};
		}
		if(_lang[Main.GL["lang"]]["_powered"]=="translate.yandex.ru"){
			var k="",v="";
			for(var i in _lang["ru"]) {
					if(k!="") k+="\n";
					if(v!="") v+="\n";
					k+=_lang["ru"][i];
					v+=i;
			}
			UrlRequestPost("http://obovse.ru/smarttv/api.php?do=translate&lang="+Main.GL["lang"],"v="+v+"&s="+encodeURIComponent(k), "translate");
			_lang[Main.GL["lang"]]["_powered"]="Powered translate.yandex.ru";
			return;
		}		
		var s=fp(text);
		if(platform=="sams") widgetAPI.putInnerHTML(bid,s);
		else bid.innerHTML=s;
	}
	catch(e){
		console.log(id);
		console.log(text);
		console.log(e);
	}
}

function loadblocked() {
	var xhr = null;
	xhr = new XMLHttpRequest();
	xhr.onreadystatechange = function () {	
		if (xhr.readyState == 4) {
		};
	};
	url='http://'+localServ+'/block.m3u';
	xhr.open('GET', url, true);
	xhr.send();
};

function dnsonline() {
	var xhr = null;
	xhr = new XMLHttpRequest();
	xhr.onreadystatechange = function () {	
		if (xhr.readyState == 4) {
			if(xhr.responseText.indexOf("ok")==-1) {
				setTimeout("dnsonline();",5000);
			}
			else {
				
			}
		};
	};
	url='http://online.lnka.ru/online.php';
	xhr.open('GET', url, true);
	xhr.send();
};


console.log("plat"+"form="+platform+" uaJ="+uaJ);
var rek_url="rek_on",rek_type="",rek_proto=0;
var Point={};
function loadadv(url,file_url,type,recurs) {
	if(rek_type=="youtube"||rek_type=="youtube2"||rek_type=="advert") return loadadv_y(url,file_url,type);
	if(ttmac) {
		Main.popUp("rek num="+rek_num+"<br>"+curTime+"/"+totalTime+"<br>"+type+"<br>"+url,300);
		
	}
	
	console.log("adv cmd="+file_url);
	console.log("query "+file_url+" "+url);
	
	if(type=="start"&&url){
		uHelper.create("directnoheader").hid().get(url).parse=function(s){
			if(is_rek&&s){
				var s=s.replace(/\n/g,"").replace(/\r/g,"");	
					
				if(s.indexOf("MediaFiles")>0||s.indexOf("VASTAdTagURI")>0){
					if(s.indexOf("VASTAdTagURI")>0){
						s=s.replace(/\[CACHEBUSTING\]/g,_.random(10000000, 99999999));
						s=s.replace(/%7BENCODED_REF_URL%7D/g,encodeURIComponent(document.referrer));
						regexp = new RegExp("VASTAdTagURI.{1,70}(http.*?)\]","ig");				
						if((items=regexp.exec(s)) != null){
							console.log("recursion loadadv "+items[1]);
							loadadv(items[1],'','start',true);									
						}
					}
					else{
						regexp = new RegExp("<MediaFile.*?video.*?((http|//).*?)\]","ig");				
						if((items=regexp.exec(s)) != null){									
							if(items[2]=="//") rek_url="http:"+items[1];
							else rek_url=items[1];
							console.log("rek="+rek_url);
						}
						else{
							regexp = new RegExp("<MediaFile.*?type=.image\/.*?>(.*?)<\/MediaFile>","i");				
							if((items=regexp.exec(s)) != null){
								rek_url=items[1].replace("<![CDATA[","").replace("]]>","");
								if(rek_url.indexOf("//")==0) rek_url="http:"+rek_url;
								rek_url="image/"+rek_url;
								console.log("rek="+rek_url);
							}
						}
					}
					regexp = new RegExp("<Impression.*?>(.*?)<\/Impression","ig");
					if(recurs==null) Point["impression"]=null;	
					while((items=regexp.exec(s)) != null){
						it=totrim(items[1].replace("<![CDATA[","").replace("]]>",""));								
						if(it.indexOf("//")==0) it="http:"+ it;
						if(Point["impression"]==null) Point["impression"]=it;
						else if(typeof Point["impression"] == "object") Point["impression"].push(it);
						else{
							var tmp=Point["impression"];
							Point["impression"]=[];
							Point["impression"].push(tmp);
							Point["impression"].push(it);
						}
					}
					 
					console.log("impress");
					console.log(Point["impression"]);
					
					var event=["start","midpoint","firstQuartile","thirdQuartile","complete","close","skip"];
					for(var i=0;i<event.length;i++){
						if(recurs==null) Point[event[i]]=null;
						regexp = new RegExp("<Tracking[^>]*?event=\""+event[i]+"\".*?>(.*?)<\/Tracking","ig");				
						while((items=regexp.exec(s)) != null){
							it=totrim(items[1].replace("<![CDATA[","").replace("]]>",""));
							if(it.indexOf("//")==0) it="http:"+ it;
							console.log(event[i]+"="+it);
							if(Point[event[i]]==null) Point[event[i]]=it;
							else if(typeof Point[event[i]] == "object") Point[event[i]].push(it);
							else{
								var tmp=Point[event[i]];
								Point[event[i]]=[];
								Point[event[i]].push(tmp);
								Point[event[i]].push(it);
							}
						}
						console.log(event[i]);
						console.log(Point[event[i]]);
						if(Point[event[i]]==null){
							if(rek_type=="citrus"||rek_type=="proto"||rek_type=="user") {}
							else if(event[i]!="close"&&event[i]!="skip"){
								if(rek_num==0) {
									rek_url="rek_on";
									rek_num++;
								}
								else{
									rek_url="";
									rek_num++;
								}
									rek_url="";
									rek_num++;
								handler="menu";
								err_rek();
								break;
							}
						}
					}
					
					Point["linkTxt"]="";
					var mtc=s.match(/<Extension type=.linkTxt..*?>(.*?)<\/Extension>/);
					if(mtc!=null) Point["linkTxt"]=mtc[1].replace("<![CDATA[","").replace("]]>","");	
					console.log("linkTxt="+Point["linkTxt"]);
					
					Point["skipTime"]=-1;
					var mtc=s.match(/<Extension.*?skipTime.*?00:00:(.*?)\]/);
					if(mtc!=null) {Point["skipTime"]=parseInt(mtc[1]);}
					else{
						var mtc=s.match(/skipoffset="00:00:(.*?)"/);
						if(mtc!=null) {Point["skipTime"]=parseInt(mtc[1]);}
						else{
							var mtc=s.match(/<Extension.*?skipTime.*?00:(.*?)\]/);
							if(mtc!=null) {Point["skipTime"]=parseInt(mtc[1]);}
							
						}
					}
					
					Point["Duration"]="";
					var mtc=s.match(/<Duration>(.*?)<\/Duration>/);
					if(mtc!=null){
						var Dtime=mtc[1].replace("<![CDATA[","").replace("]]>","").split(":");
						var el=parseInt(Dtime[Dtime.length-1]);
						if(!isNaN(el)) 
							Point["Duration"]=el;
						el=parseInt(Dtime[Dtime.length-2]);
						if(!isNaN(el)) 
							Point["Duration"]+=el*60;
						el=parseInt(Dtime[Dtime.length-3]);
						if(!isNaN(el)) 
							Point["Duration"]+=el*3600;
					}
					console.log("Duration="+Point["Duration"]);
					
					Point["ClickThrough"]="";
					var mtc=s.match(/<ClickThrough>(.*?)<\/ClickThrough>/);
					if(mtc!=null){
						Point["ClickThrough"]=mtc[1].replace("<![CDATA[","").replace("]]>","");								
					}
					console.log("ClickThrough="+Point["ClickThrough"]);
					
					Point["dstUrl"]="";
					var mtc=s.match(/dstUrl\".*?(.{1,100})\]/);
					if(mtc!=null) {Point["dstUrl"]=mtc[1];}
					if(Point["skipTime"]>5||Point["skipTime"]<0) Point["skipTime"]=5;
					console.log("skipTime="+Point["skipTime"]);
					if(s.indexOf("VASTAdTagURI")==-1) {playVast(rek_url);return;}
				}
				if(s.indexOf("VASTAdTagURI")>0){}
				else if(rek_url==""||rek_url=="rek_on"){
					if(++rek_n>0){
						console.log("EMPty 2 rek");
						is_adult=false;
						rek_url="";
						setTimeout("is_adult=true;console.log('set rek_n=0;');rek_n=0;",45000);
					}
					err_rek();
				}
				else  {console.log("whaaat rek");playVast(rek_url);}
			}
			else{
					err_rek("errrek  ");
				}				
			};
		}
		
	
	if(file_url=="half"||file_url=="skip") {
		if(file_url=="skip"){
			is_adult=false;
			if(Point["start"]){
				if(Point["impression"]){
					loadadv(Point["impression"],"half");
				}
				loadadv(Point["start"],"half");
				if(Point["dstUrl"]){
					loadadv(Point["dstUrl"],"half");
				}
				Point["start"]=null;
			}
			if(!Point["skip"]&&Point["complete"]) loadadv(Point["complete"],"half");
		}
				
		if(url){
			if(typeof url=="object"){
				for(var i=0;i<url.length;i++){
					console.log("Point url="+url[i]);
					var myImage = new Image(1, 1);
					myImage.src = url[i];
				}
			}
			else{
				console.log("Point url="+url);
				var myImage = new Image(1, 1);
				myImage.src = url;
			}
			/*addscript(url);		*/
		}
		if(file_url=="skip"){
//			UrlRequest("http://browser.appfxml.com/gstatic.php?do=rek&cid=skip&appid="+rek_type+platform+"&hardware="+Main.hardware+"&vr="+vr+"&box_server="+nServer+"&box_low="+box_low+"&title="+curCh("title"));
//			rek_url="";	
//			if(platform=="android-device") stopMedia();
//			else easystop();
//			setTimeout("gA().play(null,rek_mode);",500);  
		}
		return;
	}
};

var Main =
{
	PresearChSelected:-1,
	Password:"",
	Password2:"",
	no_save:false,
	searchStr:"",
	timeout:15,
	channels:[],
	menu:[],
	global:{},
	build:0,
	sdk:0,
	"QualityURL":[],
	"XML_URL":"",	
	"extmode":false,
	"muted":false,
	"rlogo":true,
	"Exittrue":0,
	"inputId":"",
	"hm":"",
	"virtual":0,
	"applyenter":1,
	"typeSource":"",
	"REQUEST_XML":"",
	"REQUEST_ID":0,
	"SUBREQUEST_ID":0,
	"IFRAMES":[],
	"IFRAME_BACK":0,
	"lastSearch":"",
	"defaulted":0,
	"mac":undefined
};
var DS={
		"JTVRegion":3,
		"next":1,
		"remoteip":"",
		"quality":1,
		"clear":0,
		"passwordkey":'',
		"password":'',
		"recovery":1,
		"player":'html5',
		"streamplayer":'jw',
		"fon":"",
		"lang":"ru",
		"country":0,
		"pr":70,
		"color":0,
		"search":3,
		"remote":0,
		"buffer":2,
		"ibuffer":15,
		"third":0,
		"xmode":0,
		"Pw":100,
		"Ph":100,
		"timeoutiptv":20,
		"vk_code":"",
		"vk_id":"",
		"vk_token":"",
		"audioplayer":"1",
		"headers":1,
		"fs":"1",
		"rate":0,
		"ts":0,
		"sortiptv":0,
		"acestream":"",
		"torrserve":"",
		"snow":1,
		"livesearch":0,
		"serv":"",
		"pip":0,
		"sidebar":0,
		"scrsaver":1,
		"font":"",
		"adult":0,
		"time":0,
		"zoom":"150",
		"keyboard":"",
		"return":0
};	
Main.setDefault =function(m){
	console.log("SET DEFAULT");
	console.log("platform="+platform);
	Main.GL = DS;
	var ua=navigator.userAgent.toLowerCase();
	if(document.location.href.indexOf("/workspace/")>0||model=="sonyplaystation") Main.GL["headers"]=0;	
	if(box_low2) FsetSetting(12, 1);
	if(uaJ=="lgw2") Main.GL["player"]="ifrhtml5";
	if(platform=="tizen") {
		Main.GL["player"]=Main.GL["streamplayer"]="tizen";
	}
	else if(platform=="sams"||uaJ.match(/mag|dune/)) Main.GL["player"]=Main.GL["streamplayer"]="media";
	else if(platform=="android-device"){
		Main.GL["Pw"]=1280;
		Main.GL["Ph"]=720;	
		if(Main.sdk>20) {	
			Main.GL["keyboard"]="system";
			Main.GL["player"]="html5";
			Main.GL["streamplayer"]="jw";
		}
		else Main.GL["player"]=Main.GL["streamplayer"]="media";
	}
	
	Main.GL["passwordkey"]="0000";
	if(m) return;
	console.log("ser="+JsonSerialize(Main.GL));
	Main.writeFile("settings",JsonSerialize(Main.GL));
	Main.writeFile("glsearch","");
	console.log("set="+Main.readFile("settings"));
};

var show_cc=true,arr_nv=[],is_readst=false;
function readSt(getlist){
	is_readst=true;
	var ch =[];
	try{
		ch=JsonParse(cached["start"])["channels"];
	}
	catch(e){
		Main.popUp("Error get defines list from https://raw.githubusercontent.com/komivp/appinfodl/main/index.js");
		ch =[];
	}
	if(ch==null) ch=[];
	
	console.log("readSt "+getlist);
	//ch.unshift({"source":"spider","title":"_FPConfiguring start menu_","tvg-shift":"98","logo_30x30":_img("_ST_settings.png"),"playlist_url":"cmdSetStart","description":"cmdSetStart"});
	
	ch.unshift({"source":"spider","title":"_FPConfiguring search_","tvg-shift":"98","logo_30x30":_img("_ST_settings.png"),"playlist_url":"cmdSetSearch","description":"cmdSetSearch"});
	ch.unshift({"source":"spider","title":"_FPIstoriya_","tvg-shift":"98","logo_30x30":_img("_ST_history.png"),"playlist_url":"cmdHistory","description":"cmdHistory"});
	
	ch.unshift({"source":"spider","title":"_FPTop queries_","tvg-shift":"98","logo_30x30":"_ST_search.png","playlist_url":"http://spiderxml.com/topsearch"});
	ch.unshift({"source":"spider","title":"_FPEnter search query or site URL, playlist XML / M3U_ <img width='"+css_w(22)+"' src='"+_img("_ST_search.png")+"' style='float:right;height:"+css_wh(22)+"px;padding-top:3px;'>","tvg-shift":"99","value":"","search_on":"_FPEnter search query or URL_:","logo_30x30":_img("_ST_search.png"),"playlist_url":"searchEngines","description":"search engine","presearch":"http://omnibox.spiderxml.com/?type=all"});

	//ch.push({"type":"label","title":"Сервисы <span style=\'float:right;padding-right: 20px;\'>Настроить</span>","tvg-shift":"1","logo_30x30":"none","playlist_url":""});

	
	if(Main.build>=5.5){
		ch.push({"source":"service","title":"Local Files & Plugins","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"http://remotefo.rk/treeview?host=remotefo.rk/","description":"http://127.0.0.1/treeview"});
	}
	else if(Main.build>=5.1){
		ch.push({"source":"service","title":"Ace stream torrent plugins","logo_30x30":"_ST_ace_stream.png","playlist_url":"http://remotefo.rk/treeview?pluginacetorrentplay/.xml&host=remotefo.rk/","description":"forkplayer://pluginacetorrentplay/"});
	}
	if(true) ch.push({"source":"service","title":"Torrent сайты","logo_30x30":"_ST_ace_stream.png","local":2,"mb_parser":"http://ACE_IP:6878/webui/api/service?method=get_version&format=jsonp&callback=mycallback","menu_url":"1080|remotefork|rfs","playlist_url":"http://p.lnka.ru/torrentsites/?as=md5mbhash","description":"http://p.lnka.ru/torrentsites/"});
	

	
		ch.push({"source":"service","title":"RemoteFork DLNA & Plugins","logo_30x30":"_ST_dlna.png","playlist_url":"forkdlna","description":"forkplayer://RemoteFork/"});
		ch.push({"source":"service","title":"Home media server","tvg-shift":"1","logo_30x30":"_ST_hms.png","playlist_url":"hms","description":"forkplayer://HMS/"});
		
	
	if(is_tizen){	
		 if(version_local_files>0) ch.push({"source":"service","title":"USB","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"usb://","description":"forkplayer://USB/"});
	}
	else if(platform=="sams") {
		ch.push({"source":"service","title":"USB<br>_FPPamyatTv_","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"usb://","description":"forkplayer://USB/"});
		ch.push({"source":"service","title":"ForkStore<br> App Market","tvg-shift":"1","logo_30x30":"_ST_fstore.png","playlist_url":"http://obovse.ru/smarttv/wlist.php","description":"http://forkplayer.tv/forkstore"});
		
	}	
	else if(platform=="tizen") ch.push({"source":"service","title":"ForkStore<br> App Market","tvg-shift":"1","logo_30x30":"_ST_fstore.png","playlist_url":"http://obovse.ru/smarttv/wlist.php?id=apps","description":"http://forkplayer.tv/forkstore"});


	
	if(getlist) return ch;
	for(var z=0;z<ch.length;z++){
		try{
			baseurl[ch[z]["playlist_url"]]=ch[z]["description"];
		}
		catch(e){}
	}
	
	
		console.log(ch);
	return ch;
	is_readst=true;
}

var homeurl=document.location.href;
if(homeurl.indexOf("#")!=-1) homeurl=homeurl.substr(0,homeurl.indexOf("#"));
if(homeurl.indexOf("?")!=-1) var fshomeurl=homeurl.substr(0,homeurl.indexOf("?"));
else fshomeurl=homeurl;

function JsonParse(s){
	try{
		if(s=="") return null;
		return JSON.parse(s);
	}
	catch(e){return null;}
}
function JsonSerialize(s){
	try{
		return JSON.stringify(s);
	}
	catch(e){return {};}
}

var boot=true;

function onElementFocused(e)
{
	console.log("andr onElementFocused");
	console.log(document.activeElement);
	if (document.activeElement != document.body) setTimeout("document.activeElement.blur();",50);
} 

var timestamp=-4,gnxu="";

Main.Onload=function (gm) 
{
	try{		
	if(gm==null){
		if(platform=="android-device"||uaJ=="android"){
			//document.addEventListener("focus", onElementFocused, true);	
		}
		console.log("---ONLOAD==");
		$_("main").focus();
		$_("popUp").style.display="none";
		//setTimeout('$_("description").style.display="block";',3000);
		console.log("low="+box_low);	
		console.log("low2="+box_low2);	
		setTimeout("getInfoUrl();",5000);
		if(uaJ=="dune"){
			stb=$_("dune-api");
			try{ if (!stb.init()) Main.inf("CAN'T INIT DUNE-STB-API!",1500);    
	         stb.setColorKey(1);
	         }
			catch(e){ Main.inf(e.message,4000); }
		}
		else if(uaJ=="mag"&&resolution_prefix!=null){
			console.log("replace css mag 576i");
			document.getElementsByTagName('body')[0].style.fontFamily="Arial";
			$_("top").style.fontSize="17px";
			mag_dop_top="padding-top:3px;";
		}
		else if(uaJ=="pa"){
		}
		Main.series="";
		if(platform=="sams"){
			try{
				var fileSystemObj = new FileSystem();
		    	var bValid = fileSystemObj.isValidCommonPath(curWidget.id);
		    	if (!bValid) {
		    	    fileSystemObj.createCommonDir(curWidget.id);
		    	}
			}
			catch(e){console.log(e);}
			try{Main.hardware=document.getElementById("pluginTV").GetProductCode(1);	}catch(e){Main.hardware="";}
			console.log(Main.hardware);
			//if(Main.hardware=="LN40B650_KOR") Main.hardware="UE46D7000";
			Main.mac=document.getElementById("pluginNetwork").GetMAC(1);
			Main.series = (Main.hardware.replace("BD-","").indexOf("D")!=-1||Main.hardware.indexOf("BD-E5")!=-1) ? "D":Main.series;	
			model="samsapi";
			Main.series = (Main.hardware.indexOf("C")!=-1) ? "C":Main.series;
			Main.series = (Main.hardware.indexOf("E")!=-1) ? "E":Main.series;
			try{Main.serial=webapis.tv.info.getDeviceID();
			}catch(e){Main.serial=Main.mac;}
			widgetAPI.sendReadyEvent();
			pluginAPI.unregistKey(tvKey.KEY_VOL_UP);
			pluginAPI.unregistKey(tvKey.KEY_VOL_DOWN);
			pluginAPI.unregistKey(tvKey.KEY_MUTE);
			var c = document.getElementById('pluginObjectNNavi');
			if (c) {
				c.SetBannerState(PL_NNAVI_STATE_BANNER_VOL);
			}
			window.onShow = Main.onShowEventTVKey;
		}
		else if(platform=="tizen"){
			try{
				Main.mac=webapis.network.getMac();
				Main.mac=Main.mac.toString().replace(/:/g,"").toLowerCase();
				model="tizenapi";
			}
			catch(e){console.log(e);Main.mac=undefined;}
		
			try{
				Main.hardware=webapis.productinfo.getModel();
				Main.serial=webapis.productinfo.getDuid();
			}
			catch(e){Main.hardware="undefined";}	
			
			if(gV(Main,"mac")==""){
				try{
					model="tizenapi2";
					Main.mac=cpmac;
					Main.mac=Main.mac.toString().replace(/:/g,"").toLowerCase();
					Main.hardware=cphardware;
					Main.serial=cpserial;
				}
				catch(e){console.log(e);Main.mac=undefined;}
			}
			if(gV(Main,"mac")=="") {
				model="tizencut";
				Main.mac=undefined;
			}
			//Main.popUp("Идентификатор: "+Main.mac, 2000);
			supportStorage=true;
			try{
				tizen.tvinputdevice.registerKey("0");
				tizen.tvinputdevice.registerKey("1");
				tizen.tvinputdevice.registerKey("2");
				tizen.tvinputdevice.registerKey("3");
				tizen.tvinputdevice.registerKey("4");
				tizen.tvinputdevice.registerKey("5");
				tizen.tvinputdevice.registerKey("6");
				tizen.tvinputdevice.registerKey("7");
				tizen.tvinputdevice.registerKey("8");
				tizen.tvinputdevice.registerKey("9");
				tizen.tvinputdevice.registerKey("ColorF0Red");
				tizen.tvinputdevice.registerKey("ColorF1Green");
				tizen.tvinputdevice.registerKey("ColorF2Yellow");
				tizen.tvinputdevice.registerKey("ColorF3Blue");
				tizen.tvinputdevice.registerKey("MediaPlay");
				tizen.tvinputdevice.registerKey("MediaStop");
				tizen.tvinputdevice.registerKey("MediaPause");
				tizen.tvinputdevice.registerKey("MediaRewind");
				tizen.tvinputdevice.registerKey("MediaFastForward");
				tizen.tvinputdevice.registerKey("MediaRecord");
				tizen.tvinputdevice.registerKey("MediaPlayPause");
				tizen.tvinputdevice.registerKey("ChannelList");
				tizen.tvinputdevice.registerKey("ChannelUp");
				tizen.tvinputdevice.registerKey("ChannelDown");
				tizen.tvinputdevice.registerKey("PreviousChannel");
				tizen.tvinputdevice.registerKey("Info");
				}
				catch(e){
					console.log(e);
					if(box_client=="tForkPlayer2.57m") Main.popUp(e.message);
				}
		}
		else if(uaJ=="dune"){
			try{					
				Main.mac=stb.getSerialNumber();
				Main.mac=Main.mac.toString().replace(/-/g,"");
				Main.mac=Main.mac.replace(/0000/g,"");				
				Main.serial=Main.mac;
				if(Main.mac.length>12) Main.mac=Main.mac.substr(Main.mac.length-12);
				Main.hardware=stb.getProductId()+"-"+stb.getApiVersion();
				model="duneapi";
			}
			catch(e){console.log(e);}
			if(typeof Main.hardware =="undefined") Main.hardware="DUNE";
		
			Main.writeFile("test","1");
			if(Main.readFile("test")=="1") supportStorage=true;
			else supportStorage=false;
		}
		else if(uaJ=="mag"){
			try{					
				Main.mac=stb.GetDeviceMacAddress();
				Main.mac=Main.mac.toString().replace(/:/g,"");
				Main.serial=stb.GetDeviceSerialNumber();
				Main.hardware=stb.GetDeviceModel();
				model="magapi";
			}
			catch(e){console.log(e);}
			if(typeof Main.hardware =="undefined") Main.hardware="MAG";
		
			Main.writeFile("test","1");
			if(Main.readFile("test")=="1") supportStorage=true;
			else supportStorage=false;
		}
		else if(uaJ=="spark"){
			try{			
				Main.mac=__spark_stbid__;
				Main.hardware=__model__+"/"+__appVersion__;
				Main.mac=Main.mac.toLowerCase();
				model="sparkapi";
			}
			catch(e){console.log(e);}
			if(typeof Main.hardware =="undefined") Main.hardware="SPARK";
			Main.writeFile("test","1");
			if(Main.readFile("test")=="1") supportStorage=true;
			else supportStorage=false;
		}
		else if(platform=="android-device"){
			try{
				var s=andr.cmd("initial");
				Main.signature=s;
				console.log(s);
				Main.hardware=s.split("|")[2];
				Main.build=s.split("|")[4];	
				Main.sdk=s.split("|")[1];	
				model="androidapi";
				Main.mac=s.split("|")[7];
				if(Main.mac.length<15) Main.mac="";
				Main.serial=Main.mac;
				Main.mac=Main.mac.substr(0,12);		
			}
			catch(e){console.log(e);}
		}
		else{
		if(typeof window.webOS=="object") uaJ="lgw";
		try{
			if(Main.mac==undefined){
				Main.mac=$_("device").net_macAddress;
				Main.mac=Main.mac.toString().replace(/:/g,"");
				model="lgapi";
			}
		}
		catch(e){console.log(e);}
		try{
			if(document.location.href.indexOf("sonynostorage")>0){
				supportStorage=false;
			}
			else{
				Main.writeFile("test","1");
				if(Main.readFile("test")=="1") supportStorage=true;
				else supportStorage=false;
			}
			if(tFlp=="LG"){
				Main.hardware="pc";
			}
			else if(tFlp=="sony") {
				var t=navigator.userAgent.match(/Model\/([\S]+)/);
				Main.hardware=t[1];
			}
			else if(tFlp=="lg") {				
				Main.hardware=$_("device").modelName;
				if(ua.match(/webappmanager/)&&(Main.hardware.indexOf("LF")>0||Main.hardware.indexOf("UF")>0)) uaJ="lgw2";				
			}
			else Main.hardware=tFlp;			
			Main.series = (Main.hardware.indexOf("Media")!=-1||Main.hardware.indexOf("LS")!=-1||Main.hardware.indexOf("LW")!=-1||Main.hardware.indexOf("LV")!=-1||Main.hardware.indexOf("LM")!=-1||Main.hardware.indexOf("PA")!=-1||Main.hardware.indexOf("PM")!=-1) ? "LW":Main.series;
			Main.series = (Main.hardware.indexOf("LB")!=-1) ? "LB":Main.series;		
			if(Main.hardware.indexOf("LX")>0) Main.series = "LW";
		}
		catch(e){}
		if(lg_model!="") Main.hardware=lg_model+"_webOS";
		try{
			if(Main.serial==undefined){
				Main.serial=$_("device").serialNumber;
				Main.serial=Main.serial.toString().replace(/:/g,"");
			}
		}
		catch(e){Main.serial="nonundefined";}		
		
		}
	}
	if(Main.defaulted) Main.setDefault(1);
	if(gV(Main.GL,"name")=="") Main.GL["name"]=capitalizeFirstLetter(uaJ)+"_"+Main.hardware;
	Main.GL["name"]=Main.GL["name"].replace(" ","_");

	pqrs();
	if(tmac.indexOf(Main.mac)>0) {
		Main.writeFile("rek", "");
		Main.writeFile("xr", "");
		rek_url="rek_on";
		ttmac=true;
	}
	if(document.location.href.indexOf("operatv.obovse.ru")>0) model="operatv"+model;
	console.log("VIRT="+Main.virtual);

	if(gm=="sync") readSet();
	if(TS&&gm!="sync"){
		loadinfo("_FPZagruzka_ _FPdata from server_...");
		autoimport();
		return;
	}
	confirmed.close();
	handler="menu";

	Main.inf("");	
	
	updateLoginData(Main.readFile("lastdata"));
	updateLogin();
	
	if(typeof Main.hardware !="undefined"){
		var t = Main.hardware.match(/\d+/);
		if(t!=null) Main.diag=t[0];
		else Main.diag="";
	}
	if(Main.diag<22||Main.diag>90) Main.diag="";	
	console.log("d="+Main.diag);
	console.log(Main.GL);
	if(platform=="android-device"&&Main.build>=5.2){
		sPlayer["media"]="MX Player"
		exAll=exPl=["html5","jw","manual","media","vimu"];	
		exPlV=["jw","html5","manual","media","vimu"];	
	}
	else {
		exAll=["html5","jw","media","ifrhtml5","download"];
		if(platform=="tizen"){
			exPl=["html5","jw","tizen"];
			exPlV=["jw","html5","tizen"];	
			exAll=["html5","jw","tizen","ifrhtml5","download"];
		}
		else if((platform=="sams"&&box_low2)||uaJ.match(/dune|mag/)){
			exPl=["media"];
			exPlV=["media"];
		}
		else if(uaJ.match(/webtizen|iphone|sony/)||model.match(/webos|uc/)){
			exPl=["html5","jw","ifrhtml5"];
			exPlV=["jw","html5","ifrhtml5"];
		}
		else if(box_low2){
			exPl=["media","html5","ifrhtml5"];
			exPlV=["media","html5","ifrhtml5"];
		}
		else{
			exPl=["html5","jw","media","ifrhtml5"];
			exPlV=["jw","html5","media","ifrhtml5"];
		}
	}
	if(!window.jwplayer&&platform=="sams"){
		exPl=arrDelValue(exPl,"jw");
		exPlV=arrDelValue(exPlV,"jw");
		//exAll=arrDelValue(exAll,"jw");
	}
	var kv=-1;
	$.each(exPl, function(i, v ) {
		if(v==Main.GL["player"]) kv=i; 
	});
	if(kv<0) Main.GL["player"]=exPl[0];
	
	kv=-1;
	$.each(exPlV, function(i, v ) {
		if(v==Main.GL["streamplayer"]) kv=i; 
	});
	if(kv<0) Main.GL["streamplayer"]=exPlV[0];

	initmain();
		
	if(Main.GL["font"]!="") document.getElementsByTagName('body')[0].style.fontFamily=f_font[Main.GL["font"]];
	if($_("video")!=null) $_("video").style.zIndex="0";

	if((Main.mac=="020000000000"||Main.mac=="112233445566"||Main.mac=="000000000000")){
		Main.mac="";
	}
	if(Main.build<4.7&&(platform=="android-device")) Main.mac="";
	
	if(Main.build<5.1&&(platform=="android-device")){
		Main.inf("Доступна новая версия приложения!",1800);		
	}
	var s=Main.readFileC("hm");
	if(s=="") s=Main.readFile("hm");
	if(s.indexOf(Main.mac)==-1){
		s+=Main.mac+";";
		Main.writeFileC("hm", s);
		Main.writeFile("hm", s);		
	}
	Main.hm=s;
	loadxmltv();
	}
	catch(e){
		console.log(e);
		Main.popUp("Error load: "+e.message);
	}
  };

var uWt;
function updateWeather(){
	clearTimeout(uWt);
	uWt=setTimeout("updateWeather();",2000000);
	if(Main.GL["weather"]==-1) {
		$_("weather").style.display="none";
		return;
	}
	uHelper.create("directnoheader").hid().getI("http://cloudflare.appfxml.com/browseraccount/?do=weather&box_low2="+box_low2+"&id="+Main.GL["weather"]).parse=function(s){
		console.log("weather="+s);
		$_("weather").style.display="block";
		$_inner("weather",s);
	};
}
var np_timer,np_timer_start=0,chfon=0;
function np_d(code){
	np_timer_start++;
	keyHandler({'keycode':code});
	var tm=500-np_timer_start*80;
	if(tm<50) tm=50;
	np_timer=setTimeout("np_d("+code+");",tm);
}
function np_u(code){
	clearTimeout(np_timer);
}
function onShowEvent() {
    var nnaviPlugin = document.getElementById('pluginObjectNNavi');
    nnaviPlugin.SetBannerState(1);
    pluginAPI.unregistKey(tvKey.KEY_VOL_UP);
    pluginAPI.unregistKey(tvKey.KEY_VOL_DOWN);
    pluginAPI.unregistKey(tvKey.KEY_MUTE);
};
Main.onShowEventTVKey = function() {
    pluginAPI.setOffScreenSaver();
    pluginAPI.setOffIdleEvent();
    pluginAPI.unregistKey(tvKey.KEY_VOL_UP);
    pluginAPI.unregistKey(tvKey.KEY_VOL_DOWN);
    pluginAPI.unregistKey(tvKey.KEY_MUTE);
    pluginAPI.registKey(tvKey.KEY_GUIDE);
    pluginAPI.registKey(tvKey.KEY_SOURCE);
    pluginAPI.unregistKey(203);
    pluginAPI.unregistKey(204);
    pluginAPI.registKey(613);
    pluginAPI.registKey(105);
    pluginAPI.registKey(106);
    pluginAPI.registKey(309);
    pluginAPI.registKey(612);
    pluginAPI.registKey(1118);
    pluginAPI.registKey(1219);
    pluginAPI.registKey(84);
    pluginAPI.registKey(655);
    pluginAPI.registKey(1089);
    pluginAPI.registKey(1057);
    pluginAPI.registKey(1083);
    pluginAPI.registKey(1078);
    pluginAPI.registKey(1080);
    pluginAPI.registKey(1086);
    pluginAPI.registKey(78);
    pluginAPI.registKey(1249);		
};
curWidget.onWidgetEvent = function() {
    Main.onShowEventTVKey();
};
var insetMax=20;
var insetActive=0;
var lastInset=0;
var insetSelect=0;
var insetCount=0;
var ibut=["weather","remotesrc","acesrc","widget_time"];
function allI(){
	var a=[];
	for(var i=0;i<=oInset.length;i++){
		if($_("inset"+i)!=null) a.push("inset"+i);
	}
	$.each(ibut, function(i, val ) {
		if($_(val)!=null) if($_(val).style.display!="none") a.push(val);
	});
	return a;
}
function listInset(){
	if(insetSelect<0) insetSelect=allI().length-1;
	else if(insetSelect>=allI().length) insetSelect=0;
	$_("iactive").style.background='';
	
	$.each(allI(), function(i, val ) {
		if($_(val)!=null) {
			if(i==insetActive) {
				var iB="rgb(63, 77, 81)";
				var iC="#eeeeee";
			}
			else {
				iB="none";
				iC="#eeeeee";
			}
			if(getSelect()==-1&&insetSelect==i){
				if(i!=insetActive) iB="#697e84";
				iC="#ccc";	
				if(insetSelect==insetActive) $_("iactive").style.background='rgb(108, 124, 128)';
				$_(val).style.border="2px solid rgb(85, 144, 231)";
			}
			else $_(val).style.border="2px solid transparent";
			$_(val).style.background=iB;
			$_(val).style.color=iC;
			if($_("insetbrd"+i)!=null){
				if(i==insetActive||i==insetActive-1||((i==insetSelect||i==insetSelect-1)&&getSelect()==-1)) $_("insetbrd"+i).style.borderRight="1px solid transparent";
				else $_("insetbrd"+i).style.borderRight="1px solid #1f1f1f";
			}
			$_(val).onmousemove=function(){if(handler=='menu') {setSelect(-1);insetSelect=i;linkOver();}};
			$_(val).onmousedown=function(){setSelect(-1);insetSelect=i;p_d();};
			$_(val).onmouseup=function(){setSelect(-1);insetSelect=i;p_u();};
			$_(val).onclick=function(){if(!Main.long_left) {insetSelect=i;playInset(val);} Main.long_left=false;};
		}
	});
	
}
var icodef="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABcAAAAXCAYAAADgKtSgAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZdEVYdFNvZnR3YXJlAHBhaW50Lm5ldCA0LjAuMTnU1rJkAAAB9klEQVRIS7XUPUhVcRzGcd+7VxKVm5UVhW5BYINgEEpDbY7SptEggotbDg1NDQZCQjpFBDY4+EJGWE1aCAaBLqJS0CJEbiaCZXX7Pvfv0fPYcTs+8OHe3znc3zn/t1uUz+ePTeLFtCReTIsXR6ca53EJ51CFxFg/KzzFuIg+TGIRa/iEF+hGHSzWzwrPNbzHT3zBON5gBv1731+jCfuxflaE6I3V+Cv+YgefMY0W1KMCd7EJjaQRhVg/K0I0FbP4DjV8gFtoQAmidOIjfkHTdgrez4oQzbGmI3rTM0iKRncPmqYt3IH3syLsijF0oRXtUJNSxKN5fod1zOMbRpC1flaE7fYBV3AWGu4COlCOKPfxB/qRPn/jJWqtnxVhH2uBLqAZP6AbWtw2KFrwXmixdU/0XSPJWT8rwgGZw1XoQXpr/VCWEe1rTdMNDEAvoPtTqLF+VoSTN4oenMAjaMgyiDLEcxMb0P0hZKyfFSE6eW+hOVdz7XM1rkQ80fRsQ7vlNryfFSEa+is8gXaAHnAah6MFfo5dPMNJeD8rDqKtpoO0Cs1tUi5jCVpI7bJCrJ8VHh3pCejP6iGuQ6dUD3uMFTzFfmPF+lnxf3SkdfKGod2g06g/MDXXHBemIh7rZ8XRyaIWOdQgg8RYv3iRtsSLaUm8mI580T9yJyqr4N64nwAAAABJRU5ErkJggg==";

var insCache="";
function insetUpdate(){
	console.log("insetUpdate "+insCache);
	try{
		var i = insetActive;
		if(oInset[i].icon=="err") var ico=icoerr;
		else if(oInset[i].icon=="none") {
			dsp="none";
			ico=icodef;
		}
		else if(oInset[i].getIcon()==""||oInset[i].icon=="def") ico=icodef;
		else ico=_img(oInset[i].getIcon());
		
		$_inner("insetttl"+i,oInset[i].getTitle());
		$_("imginset"+i).src=ico;
		$_("imginset"+i).style.display="block";
	}
	catch(e){
		console.log(e);
	}
	listInset();
}
function renderInset(){
	console.log("renderInset "+insetActive+"|"+insetCount+"|"+$_("inset").offsetWidth); 
	//console.trace();

	if(insCache==insetActive+"|"+insetCount+"|"+$_("inset").offsetWidth) return insetUpdate();
	var html="";
	var rl=$_("inset").offsetWidth-38-(8*insetCount)-5-5;
	var rlp=100*rl/$_("inset").offsetWidth;
	insetW=(rlp/(oInset.length)).toFixed(2)-0.01;
	if(insetCount<3) {
		insetW=46;
	}
	for(var i in oInset){
		//console.log(i); 
		var dsp="block";
		if(oInset[i].icon=="err") ico=icoerr;
		else if(oInset[i].icon=="none") {
			dsp="none";
			ico=icodef;
		}
		else if(oInset[i].getIcon()==""||oInset[i].icon=="def") ico=icodef;
		else ico=_img(oInset[i].getIcon());
		html+="<div id='inset"+i+"' title='"+oInset[i].getTitle()+"' style='height: 30px;width:"+insetW+"%;float:left;border-radius: 10px 10px 0px 0px;overflow: hidden;'>"+
		"<img id='imginset"+i+"' height='"+css_wh(23)+"' style='max-width:"+css_w(23)+"px; width:45%; float:left;display:"+dsp+";padding-top:"+css_wh(6)+"px;padding-left:"+css_w(4)+"px;' onerror=\"onImgError(this);\" src='"+ico+"' />"+		
		(i==insetActive?"<img id='iactive' onmouseout=\"this.style.background='';\" onmousemove=\"if(handler=='menu') this.style.background='rgb(108, 124, 128)';\" width='"+css_w(10)+"' height='"+css_wh(10)+"' style='border-radius:5px;float:right;padding:1px 3px;margin-top:"+css_wh(12)+"px;' src='"+icoclose+"'/>":"")+
		"<div id='insetttl"+i+"' style='height: 80%;overflow: hidden;background-color:transparent;margin:3px 0px 0px 5px;'>"+oInset[i].getTitle()+"</div>" +
		"</div><span  id='insetbrd"+i+"' style='width: 3px;margin: 5px 0px;border-right: 1px solid rgb(31, 31, 31);float: left;'>&nbsp;</span>";			
	}
	i++;
	html+="<div id='inset"+i+"' title='New inset' style='height: 30px;margin-left: 3px;  border-radius: 50%;float:left;'>"+
		"<img id='imginset"+i+"' width='30' height='24' style='padding:3px 2px 3px 3px;' alt='+' src='"+_img("_ST_page_plus.png")+"' />"+		
		"<div id='insetttl"+i+"' style='overflow: hidden;background-color:transparent;'></div>" +
	"</div>";	
	$_inner("inset",html);
	listInset();
	insCache=insetActive+"|"+insetCount+"|"+$_("inset").offsetWidth;
}
var oldinset=null;
var insetSets={};
function newInset(m){
	if(insetCount==insetMax) {
		Main.popUp("Уже открыто максимальное количество вкладок!", 2000);
		return;
	}
	breakScreen("about:blank");
	oInset.push(OeInit(Inset));
	insetCount=oInset.length;
	insetActive=insetCount-1;
	if(m) gA().is_private=1;	
	renderInset();
	listInset();
	gotoStart();
}
function playInset(v){
	console.log("PlayInset "+insetSelect);
	if($_("ext").style.display=="block") $_("ext").style.display="none";	
	if($_("vk").style.display!="none") {
		$_("vk").style.display="none";
		handler="menu";
	}
	chGroupSel=0;
	if(insetSelect!=insetActive){
		oInset[insetActive].stopLoad();
	}
	if(insetSelect==oInset.length){
		newInset(0);
	}
	else if(insetSelect>oInset.length){//"weather","remotesrc","acesrc","widget_time"
		if(v==null) v=allI()[insetSelect];
		if(v=="weather") oRequestUrl("http://cloudflare.appfxml.com/browseraccount/?do=weather&id=set");
		else if(v=="remotesrc"||v=="acesrc") updateRemote();
		else if(v=="widget_time"){
			m=[]; for(var i=-11;i<=11;i++) {
				var t = new Date(T.inetTime + i * 3600000);
				var dstring = to(t.getHours(),t.getMinutes());
				m.push({"title":dstring,"playlist_url":"about:settings#set:JTVRegion:"+i+":return"});
			}
			Main.ShowMenu("onlymenu",m);
		}
		return;
	}
	else if(insetSelect!=insetActive){
		insetActive=insetSelect;		
		renderInset();
		oInset[insetActive].navigateHist(-1);
		listInset();
	}
	else if(insetSelect==insetActive){
		if(oInset[insetActive].get("b")=="1") Main.popUp("_FPEtaVklBzabl_!<br>_FPDlRvIn_ _FPMenu_ / _FPRazblVkl_", 1500);
		else {
			console.log("Close "+insetSelect);
			confirmed.create("_FPClose tab_? "+oInset[insetSelect].title).fun0=function(){
				console.log("close "+insetSelect);				
				oldinset=oInset.splice(insetSelect,1);
				for(var i=0;i<insetMax;i++){
					if(oInset[i]!=null){
						oInset[i].id=i;
						oInset[i].save();
					}
					else Main.writeFile("url"+i,"");
				}
				if(oInset.length==0) {
					newInset(0);
				}
				insetCount=oInset.length;
				if(insetActive>insetCount-1) insetActive=insetCount-1;		
				insetSelect=insetActive;
				Main.writeFile("urlInset",insetActive);
				renderInset();
				listInset();
				oInset[insetActive].navigateHist(-1);
				
			};
		}
	}
	
	Main.writeFile("urlInset", insetActive);
	/*
	setSelect(-1);
	Main.ShowMenu("favmenu");
	return;
	
	if(insetSelect==insetCount+2){
		tmf();
		return;
	}
	if(insetSelect==insetCount+3){
		setSelect(-1);
		Main.ShowMenu("topmenu");
		return;
	}
	
	if(is_ifr()) return;


	if(insetSelect==insetCount){
		
	}
	 */
	
};

var timerShowLoad=null,toploading=0,shn=0;

function setNAvUrl(){
	
}
Main.showNav= function(nk) {
	
	var link=getInfoLink();
	if(is_start()) link="about:blank";
	var html="",navtitle="",dopimg="";

	if(curPage.global["setcache"]!="") {
		dopimg+="<img align='left' title='Страница взята с кеша от "+dt(curPage.global["setcache"],true,false,true)+"' style='padding-top: "+css_wh(4)+"px;' width='"+css_w(20)+"' src='"+_img("_ST_fcache.png")+"' />";
	}
	else if(typeof curPage.global["cacheinfo"]!="undefined"&&curPage.global["cacheinfo"]!=null){
		if(curPage.global["cacheinfo"].indexOf("FROMCACHE")>0) {
			dopimg+="<img align='left' title='Кеш парсера от "+dt(curPage.global["cachetime"],true,false,true)+"' style='padding-top: "+css_wh(4)+"px;' width='"+css_w(20)+"' src='"+_img("_ST_cache.png")+"' />";
		}
	}
	for(var i=0;i<curPage.channels.length;i++){
		if(gV(curPage.channels[i],"stream_url").indexOf("http://mylist.obovse.ru/hls/")==0||gV(curPage.channels[i],"stream_url").indexOf("/hls/userencrypt/")>0) {
			dopimg+="<img align='left' title='Ссылки на видеофайлы на этой странице зашифрованы и не могут быть сохранены или скопированы!' style='padding-top: "+css_wh(4)+"px;' width='"+css_w(20)+"' src='"+_img("_ST_ssl.png")+"' />";
			break;
		}
	}

	if(curPage.IFRAMES.length){
		var xc=0,xa=0;
		for(var i in curPage.IFRAMES){
			xa++;
			if(curPage.IFRAMES[i]["src"]){
				xc++;
			}
		}
		
		dopimg="Iframe:";
		Main.typeSource=xc+"/"+xa;
	}
	if(gA("is_private")) Main.typeSource+=" Инкогнито";
	html+="<span id='navinfo2' style='float:left;color:gray;'>"+dopimg+"<svg xmlns='http://www.w3.org/2000/svg' style='float: left;padding: "+css_w(4)+"px;' height='"+css_wh(20)+"' width='"+css_w(20)+"' viewBox='0 0 48 48'><path d='M0 0h48v48h-48z' fill='none'></path><path d='M22 34h4v-12h-4v12zm2-30c-11.05 0-20 8.95-20 20s8.95 20 20 20 20-8.95 20-20-8.95-20-20-20zm0 36c-8.82 0-16-7.18-16-16s7.18-16 16-16 16 7.18 16 16-7.18 16-16 16zm-2-22h4v-4h-4v4z' fill='#808080' class='color000 svgShape'></svg>	 "+Main.typeSource+" | </span><span id='navurl' style='padding-left: 5px;float:left;overflow:hidden;max-width:"+css_w(800)+"px;'>"+getNavU(link)+"</span>";
	


	for(var i=oInset[insetActive].history.length-1;i>-1;i--){
		var ins=oInset[insetActive].history[i];
		if(navtitle!="") navtitle+=" / ";

		if(is_start(ins["url"])) {
			navtitle+=fp("_FPStartovoeMenu_");
		}
		else if(gV(ins,"title")!="") {
			navtitle+=ins["title"].replace(/<.*?>/g,"");
		}
		if(gV(curPage.global,"navigate")!="") navtitle="<span style='color:white;'>"+curPage.global["navigate"]+"</span>";
		$_inner("navigate",html+"<span id='navtitle' style='padding-left:5px;width: "+css_w(200)+"px;float:left;color:gray;'> - "+navtitle+"</span>");
		if($_("navigate").offsetWidth>css_w(1280)||is_start(ins["url"])) break;
	}
	
	sidebar_show();
};
function page_rs(t){
	if(t==null) t=$_("page_load");
	if(t.src.indexOf("stop")>0){
		oInset[insetActive].stop();
	}
	else if(t.src.indexOf("reload")>0){
		oInset[insetActive].reload();
	}
}
function is_loadpage(m){
	if($_("page_load")==null) return;
	if(m!=null){
		if(m==-1){
			return is_loadpage(0);
		}
		if(m) {
			console.trace();
			$_("page_load").src=_img('_ST_page_stop.png');
		}
		else $_('page_load').src=_img('_ST_page_reload.png');
	}
	else if($_("page_load")!=null) if($_("page_load").src.indexOf("stop")>0) return 1;
	else return 0;
}
function stopLoadPage(){
	console.log("stopLoadPage");
	oInset[insetActive].stopLoad();
}
var sdbar=null,sdbarSel=0;
function sidebar_play(){	
	oInset[insetActive].navigate(sdbar[sdbarSel]);
}
function sidebar_show(n){
	if(n!=null) sdbarSel=n;
	oInset[insetActive].focused();
}

function menu_play(){
	if(typeof gP().menu[menuSel]=="undefined") return;
	if(menuSubSel>=0) oInset[insetActive].navigate(gP().menusub[menuSubSel]);
	else if(gP().menu[menuSel]["playlist_url"]=="submenu"){
		$_("menu"+menuSel+"sub").style.display="block";
		gP().menusub=gP().menu[menuSel]["submenu"];
		menuSubSel=-1;
		
	}
	else oInset[insetActive].navigate(gP().menu[menuSel]);
}
function menu_hideSub(n){
	if(gP().menu.length<1) return;
	if(n==null){
		for(var i=0;i<gP().menu.length;i++) if($_("menu"+i+"sub")!=null) $_("menu"+i+"sub").style.display="none";
	}
	else if($_("menu"+n+"sub")!=null) $_("menu"+n+"sub").style.display="none";
	menuSubSel=-2;
}
function menu_sel(){
	try{
		if(gP()!=null){
			if(gP().menu.length<1||$_("menu0")==null) return
			if(menuSubSel>-2){
				if(menuSubSel>gP().menusub.length-1) {
					menuSubSel=-2;
					oInset[insetActive].focused(0);
					return;
				}
				else {
					for(var i=0;i<gP().menusub.length;i++){
						if(i==menuSubSel&&getSelect()==-3) {
							$_("menu"+menuSel+"sub"+i).style.border="2px solid red";
						}
						else {
							$_("menu"+menuSel+"sub"+i).style.border="2px solid transparent";
						}
					}
				}
			}
			if(menuSel>gP().menu.length-1) menuSel=0;
			else if(menuSel<0) menuSel=gP().menu.length-1;
			for(var i=0;i<gP().menu.length;i++){
				if(i==menuSel&&getSelect()==-3&&menuSubSel<0) {
					$_("menu"+i).style.border="2px solid red";
				}
				else {
					$_("menu"+i).style.border="2px solid transparent";	
				}
			}
		}
	}
	catch(e){
		console.log(e);
	}
}
function sidebar_sel(){
	if(Main.GL["sidebar"]!="1") return
	if(sdbarSel>sdbar.length-1) sdbarSel=0;
	else if(sdbarSel<0) sdbarSel=sdbar.length-1;
	for(var i=0;i<sdbar.length;i++){
		if($_("sdbar"+i)!=null){
			if(i==sdbarSel&&getSelect()==-2) $_("sdbar"+i).style.border="2px solid rgb(85, 144, 231)";
			else $_("sdbar"+i).style.border="2px solid transparent";
		}
	
	}	
}
var hideRight=false;


var omni_hor=2;
var omniBut=[];
omniBut.push({"id":"kb1","onclick":"gotoStart();","img":"_ST_page_home.png","quick":"blue"});
omniBut.push({"id":"kb2","onclick":"tmf();","img":"_ST_page_back.png"});
omniBut.push({"id":"kb3","onclick":"oInset[insetActive].forward();","img":"_ST_page_fwd.png"});
omniBut.push({"id":"kb4","onclick":"page_rs();","img":"_ST_page_reload.png"});
omniBut.push({"id":"top2text","onclick":"editUrl();","img":"_ST_page_home.png"});
omniBut.push({"id":"kb5","onclick":"Main.ShowMenu('favmenu');","img":"_ST_page_fav_off_white.png","quick":"green"});
omniBut.push({"id":"kb6","onclick":"Main.ShowMenu('topmenu');","img":"_ST_page_menu_white.png","quick":"yellow"});
function omniSel(n){
	if(n!=null)  {
		if(n=="+") omni_hor++;
		else if(n=="-") omni_hor--;
		else omni_hor=n;	
	}
	if(omni_hor>=omniBut.length) omni_hor=0;
	else if(omni_hor<0) omni_hor=omniBut.length-1;
	for(var i=0;i<omniBut.length;i++){
		if(getSelect()==-4&&omni_hor==i) $_(omniBut[i]["id"]).style.border="2px solid #5590e7";
		else $_(omniBut[i]["id"]).style.border="2px solid transparent";
	}
}
function editUrl(){
	if(handler=="menu"){
		var v=gP("XML_URL").split("#POST")[0];
		if(v.indexOf("searchEngines")==0) v=v.split("|")[1];
		if(v=="about:blank") v="";
		setSelect(-4);
		VK.open({el:{"title":"_FPEnter search query or URL_","playlist_url":"searchEngines","type":"omnibox","presearch":"http://omnibox.spiderxml.com/?type=all","value":v,"search_on":"_FPEnter search query or URL_"}});
	}
}
var lastResel="";
function reselAll(n){
	if(n!=null) setSelect(n);
	var hsh=getSelect()+" "+menuSel+" "+menuSubSel+" "+sdbarSel;
	if(lastResel!=hsh){
		listInset();
		menu_sel();
		sidebar_sel();
		omniSel();
	}
	lastResel=hsh;
}
function osetPos(x,y){
	console.log("is_ifr "+is_ifr()+"sel="+getSelect());
	if(lastsel==-4&&select!=-4) reselAll();
	if(x==0){
		margin=0;
		if(y==-1){
			if(getSelect()==-4) setSelect(-1);			
			else if(getSelect()==-3) {
				if(menuSubSel<0) {
					if(Main.GL["sidebar"]=="1") setSelect(-2);
					else setSelect(-4);
				}
				else{
					return menu_sel(--menuSubSel);
				}
			}
			else if(getSelect()==-2) setSelect(-4);			
			else {
				var row=-1;
				if(getSelect()>=0) {
					if(gP()==null) {console.log("set row 0");row=0;}
					else if(typeof gP().sPos[getSelect()]=="undefined") row=0;
					else row=gP().sPos[getSelect()][1];
					if(row==0){
						if(gP()!=null&&gP().menu.length) setSelect(-3);
						else if(Main.GL["sidebar"]=="1") setSelect(-2);
						else setSelect(-4);
					}
				}
				if(gP()!=null&&row!=0) oInset[insetActive].posStart(0,-1);	
			}
			if(plmini_on) {
				clearTimeout(plmini_timer);
				videoLoad("off");
				plmini_timer=setTimeout("play_mini();",1300);
			}
		}
		if(y==1){
			if(getSelect()==-1) setSelect(-4);			
			else if(getSelect()==-4) {
				if(Main.GL["sidebar"]=="1") setSelect(-2);
				else if(typeof gP()=="undefined") setSelect(-1);
				else if(gP().menu.length) setSelect(-3);
				else oInset[insetActive].focused(0);
			}			
			else if(getSelect()==-3) {
				if(menuSubSel==-2) oInset[insetActive].focused(0);
				else{						
					return menu_sel(++menuSubSel);
				}
			}
			else if(getSelect()==-2&&gP().menu.length) setSelect(-3);
			else if(getSelect()==-2) oInset[insetActive].focused(0);
			else {
				oInset[insetActive].posStart(0,1);
			}
			if(plmini_on) {
				clearTimeout(plmini_timer);
				videoLoad("off");
				plmini_timer=setTimeout("play_mini();",1300);
			}
		}
		linkOver();
	}
	if(y==0){
		if(x==1){
			if(getSelect()==-4){
				return omniSel("+");
			}
			else if(getSelect()==-3) {
				menu_hideSub();
				return menu_sel(++menuSel);		
			}
			else if(getSelect()==-2) return sidebar_show(++sdbarSel);				
			else if(getSelect()==-1){
				listInset(++insetSelect);
				oInset[insetActive].hint();
				return;
			}
			if(gP("XML_URL").indexOf("tosettings")==0||gP("XML_URL")=="cmdSetSearch"||gP("XML_URL")=="cmdSetStart"){
				Main.changeSettings(curCh()["playlist_url"],key);
			}
			else{
				oInset[insetActive].posStart(1,0);					
			}
		}
		if(x==-1){
			if(getSelect()==-4){
				return omniSel("-");
			}
			else if(getSelect()==-3) {
				menu_hideSub();
				return menu_sel(--menuSel);		
			}
			else  if(getSelect()==-2) return sidebar_show(--sdbarSel);				
			else if(getSelect()==-1){
				listInset(--insetSelect);
				oInset[insetActive].hint();
				return;
			}
			oInset[insetActive].posStart(-1,0);					
			
		}
	}
	if(gP()==null) reselAll();
}
function _img(s){
	if(typeof s == "undefined") s="_ST_1px.png"; 
	else if(s.match(/^.{0,3}(none|hidden|undefined)/)) s="_ST_1px.png";
	s=s.replace("_ST_","/staticfiles/fimg/");	
	
	if(s.indexOf("ndate")>0) {
		var mtc=s.match(/ndate(.*?)_/);
		if(mtc!=null) n=mtc[1];
		else n=999999;
	}
	else n=180929;
	if(version_local_files>=n&&!s.match(/visual(2|3).gif$/)&&(!s.match(/fon..?\.jpg$/)||s.indexOf("fon20.jpg")>0)){
		s=s.replace("/staticfiles/fimg/","static/");
	}
	return s;
}

var rates={};

var lastsel=0,hmenu="",cVc=0;

var adop="",ncc=0,sPos={},sPosX=0,sPosY=0;

function t_s(t,index){
	console.log("on touch start");
	if(index!=null&&getSelect()!=index) gA().focused(index,t);
	Main.long_t=1;Main.t_timer=setTimeout('Main.long_t=0;Main.ShowMenu();',1200);
}
function t_e(){
	if(Main.long_t){
		Main.long_t=0;
		console.log("on touch end");
		clearTimeout(Main.t_timer);
	}
}

function p_d(t,index){
	if(index!=null&&getSelect()!=index) gA().focused(index,t);
	Main.long_left=false;Main.long_timer=setTimeout('Main.long_left=true;Main.ShowMenu();',700);
}
function p_u(){
	clearTimeout(Main.long_timer);
}
function p_c(ind){
	if(handler=="context") return;

	if(!Main.long_left) {
		oInset[insetActive].play(ind);
	}
	
	Main.long_left=false;
}
function showMem(){
	return;	
}
function set_times(mode){
	//console.log("set_times "+old_p+" / "+curPage.channels.length);
	if(is_start()||ftimes==null||gP()==null) return;
	try{
		for(var i=0;i<gP("channels").length;i++){
			if(gV(gP("channels")[i],"stream_url")!=""){
				if(typeof ftimes[getIdent(i)]!="undefined") {
					$_("titleid"+i).style.textDecoration="line-through";
					
				}
				else if(mode) $_("titleid"+i).style.textDecoration="";
				
				if(typeof allTimes[getIdent(i)]!="undefined"&&$_("numch"+i)!=null) {
					if(allTimes[getIdent(i)]["d"]!=Main.hardware+" ("+Main.mac+")"){
						$_("numch"+i).style.textDecoration="underline";
					}
					else $_("numch"+i).style.textDecoration="";
				}
				
			}
		}
	}
	catch(e){
		console.log(e);
		
	}
}
var stopAnim = false,elAnim=null;
function animateTitle(scrollingWidth){
	var id=$_('titleid'+getSelect());
    if(!stopAnim&&id!=null){
	    elAnim = $(id);
	    elAnim.animate({
	    	left: "-=30"
	    	}, 
	       {
	            duration: 800, 
	            easing: 'linear',
	            complete: function(){
	            	//console.log("roll compl "+elAnim.css("left").split("px")[0]+"/"+elAnim.offset().left);
	                if(elAnim.css("left").split("px")[0] < -1*scrollingWidth){
	                	elAnim.css("left", 0);
	                	setTimeout(function(){
		                	if(!stopAnim) animateTitle(scrollingWidth);
		                },1000);
	                }
	                else if(!stopAnim) animateTitle(scrollingWidth);
	            }
	       
	     });
    }
}
function stopRoll(){
	if(elAnim!=null){
		stopAnim=1;
		elAnim.stop(true, true).css("left", "0");
		elAnim=null;
	}
}
var rollTimer;
function rollTitle(w)
{
	clearTimeout(rollTimer);
	rollTimer=setTimeout(function(){
		var id=$_('titleid'+getSelect());
		if(id!=null){
			stopRoll();
			var scrollingWidth = $($_('titleid'+getSelect())).width()-$($_('title'+getSelect())).width();
			console.log("roll pos "+$(id).css("position"));
			if(w==null&&$(id).css("position")=="relative"&&scrollingWidth>0){
			    stopAnim = false;
			    console.log("roll "+scrollingWidth+"/");
			    animateTitle(scrollingWidth+15);
			}
		}
	},1000);
			
};

function addHandler(object, event, handler, useCapture) {
    if (object.addEventListener) {
        object.addEventListener(event, handler, useCapture ? useCapture : false);
    } else if (object.attachEvent) {
        object.attachEvent('on' + event, handler);
    } else {console.log("Add handler is not supported");}
}


var lastScroll=0, progScroll=0,tmpsel=0;
function scrollSite(){
	t_e();
	console.log("progScroll "+progScroll);
	var curPage=gP();
	buff.cleartop();
	if(!progScroll){
		gP().renderChannels(null,"focused");	
	}
	else {
		console.log("skip scroll after keypad");
	}
	progScroll=0;
}
var stpeI,mcanc=10,CAS=[];
function linkOver(s,el,cb){
	if(handler=='context'||handler=='vk'||handler=='move'||handler=='confirm'||handler=='group') return;
	oInset[insetActive].focused(s,el);
	return;
}


var lapsetimer,timerScroll;

var chOrig,chLast=0,modeGroup=false;

RegExp.escape = function(text) {
    return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, "\\$&");
};
var subMenu=[],submenuSelect,submenuParent,submenuSelIcon={},selfbookm=false;
function closeSubMenu(){
	if($_("submenu")!=null) $("#submenu").remove();
	subMenu=[];
}
function showSubMenu(m,sub){
	
	if($_("submenu")!=null) $("#submenu").remove();

	selfbookm=false;
	$_("MenuCh").style.display="block";
	$_("menuCh"+menuSelect).style.backgroundColor=rgba("rgb(70, 77, 90)");
	handler="context";
	var mR=$_("MenuCh").offsetLeft+$_("MenuCh").offsetWidth;
    var div   = document.createElement('div');
	div.id="submenu";
	div.style.color="#EEEEEE";
	div.style.overflow="visible";
	div.style.textAlign="left";
	div.style.width="auto";
	div.style.maxWidth="390px";
	div.style.border="1px solid gray";
	div.style.fontSize="23px";
	div.style.backgroundColor="#323c42";
	submenuSelect=0;
	submenuParent=menuSelect;
	div.style.position="absolute";
	var curPage=oInset[insetActive];
	subMenu=[];
	if(sub!=null) subMenu=sub;
	else if(m!=null){
		if(m=="cmdSorting"){			
			var logo="<img src='"+_img("_ST_ok.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> ";		
			subMenu.push({"title":"_FPTop_ (+1)", "cmd":"cmdSetSorting","opt":"1"});
			subMenu.push({"title":"_FPpoumolch_ (0)", "cmd":"cmdSetSorting","opt":"0"});
			subMenu.push({"title":"_FPBottom_ (-1)", "cmd":"cmdSetSorting","opt":"-1"});			
		}
		else if(m=="cmdAudio"){
			
			if(vk_repeat) var logo="<img src='"+_img("_ST_ok.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> Повтор";
			else logo="Повтор";
			subMenu.push({"title":logo, "cmd":"cmdAudioRepeat"});
			subMenu.push({"title":"Перемешать", "cmd":"cmdAudioShuffle"});
			/*subMenu.push({"title":"Визуализация 1", "cmd":"cmdAudioV","opt":"1"});
			subMenu.push({"title":"Визуализация 2", "cmd":"cmdAudioV","opt":"2"});*/
			subMenu.push({"title":"Визуализация 1 ", "cmd":"cmdAudioV","opt":"3"});
			
		}
		else if(m=="Bookmarks"||m=="cmdMoveBookmarks"){
			if(m=="Bookmarks"){
				var s1="_FPDobavitV_";
				var s2="";
			}
			else{
				s1="_FPPeremV_";
				s2="cmdMove";
			}
			if(gP().is_iptv>2&&select>=0&&curCh("stream_url")!=""&&curCh()["parser"]==""){
				logo="<img src='"+_img("_ST_1px.png")+"' id='selfbookmarkimg' width="+css_w(21)+" height="+css_wh(16)+" /> ";
				subMenu.push({"title":logo+"Самообновляемая закладка", "cmd":"selfbookmark"});
			}
			if(Main.readFile("zakladki.xml")!="") subMenu.push({"title":s1+" _FPzakladki_ / _FPRaznoe_", "cmd":s2,"opt":"zakladki.xml"});
			if(Main.readFile("zakladki.xml")!="") subMenu.push({"title":s1+" _FPzakladki_ / _FPSeriali_", "cmd":s2,"opt":"zakladkiSerials.xml"});
			if(Main.readFile("zakladki.xml")!="") subMenu.push({"title":s1+" _FPzakladki_ / _FPFilmi_", "cmd":s2,"opt":"zakladkiFilms.xml"});
			if(Main.readFile("zakladki.xml")!="") subMenu.push({"title":s1+" _FPzakladki_ / IPTV", "cmd":s2,"opt":"zakladkiIPTV.xml"});
			s=Main.readFile("bookmarks");
			var dopch=[];
			if(s!=""){
				var sd=JsonParse(s);
				if(sd!=null) {
					dopch=sd;
				}
			}
			for(var i=0;i<dopch.length;i++) {
				if(typeof dopch[i]["logo_30x30"] !="undefined") var logo="<img src='"+_img(dopch[i]["logo_30x30"])+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+s1+" "+dopch[i]["title"];
				else logo=s1+" "+dopch[i]["title"];
				if(dopch[i]["playlist_url"]!="bookmarks/toolbar")
					subMenu.push({"title":logo, "cmd":s2,"opt":dopch[i]["playlist_url"]});
			}
			
			logo="<img src='"+_img("_ST_plus.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+s1+" Новую папку";
			subMenu.push({"title":logo, "cmd":s2,"opt":"bookmarks/addnew"});
			
			subMenu.push({"title":s1+" _FPBookmark toolbar_", "cmd":s2,"opt":"bookmarks/toolbar"});
			logo="<img src='"+_img("_ST_b_c.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+s1+" _FPVneshnie_ _FPzakladki_";
			subMenu.push({"title":logo, "cmd":s2,"opt":"bookmarks/addext"});
			
			logo="<img src='"+_img("_ST_b_c.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+s1+" _FPVneshnie_ _FPzakladki_ 2";
			subMenu.push({"title":logo, "cmd":s2,"opt":"bookmarks/addext2"});
			
			logo="<img src='"+_img("_ST_b_c.png")+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+s1+" _FPVneshnie_ _FPzakladki_ 3";
			subMenu.push({"title":logo, "cmd":s2,"opt":"bookmarks/addext3"});
			
		}
	}
	else{
		subMenu.push({"title":"_FPRename_","cmd":"cmdRename"});
		if(gP("XML_URL").indexOf("bookmarks/")!=0&&gP("XML_URL").indexOf("zakladki")!=0)
		{
			subMenu.push({"title":"_FPChangeURLicon_","cmd":"cmdUrlIcon"});
			subMenu.push({"title":"_FPSelectIcon_","cmd":"cmdSelIcon"});
			subMenu.push({"title":"_FPEdit URL_","cmd":"cmdEditUrl"});
		}
	}
	if(getSelect()>=0) if(curPage.curCh("playlist_url").indexOf("bookmarks/")==0) subMenu.push({"title":"_FPDelete_","cmd":function(){
			var x=0,d=0;
			markedObj.entries(function(ch,n){
				d++;
				x+=parseInt(xhr_bookmark(ch["playlist_url"],"count"));
			});			
			confirmed.create("_FPAre you sure_?<br>("+d+" папок, "+x+" закладок)").fun0=function(){
				var g=getSelect();				
				markedObj.entries(function(ch,n){
					g--;
					setSelect(-1);
					xhr_bookmark(ch["playlist_url"],"alldel");
				});
				if(g<0) g=0;
				setSelect(s);
				oInset[insetActive].reload();
			};
			markedObj.cancel();
		}});
	var html="";
	for(var i=0;i<subMenu.length;i++){
		if(gV(subMenu[i]["icon"])!="") subMenu[i]["title"]="<img src='"+_img(subMenu[i]["icon"])+"' width="+css_w(21)+" height="+css_wh(16)+" /> "+subMenu[i]["title"];
		if(subMenu[i]["title"].indexOf("img src")==-1) subMenu[i]["title"]="<span style='padding-left:"+css_w(28)+"px;height:"+css_wh(25)+"px;padding-top:2px;'></span>"+subMenu[i]["title"];
		html+="<div"+FgetSetting(1,[" onmousemove=\"submenuSelect="+i+";Main.ShowMenuPos(submenuSelect,true);\" onclick=\"submenuSelect="+i+";subMenuEnter();\"",""])+" id='submenuCh"+i+"' class='menuchannel' style='width:auto;height:"+css_wh(25)+"px;overflow:hidden;'>"+subMenu[i]["title"]+"</div>";
	}
	div.innerHTML=fp(html);
	div.style.top=($_("menuCh"+menuSelect).offsetTop+$_("MenuCh").offsetTop)+"px";
	$_("main").appendChild(div);
	if($("#site").width()-mR<370) $_("submenu").style.left=($_("MenuCh").offsetLeft-$("#submenu").width()-1)+"px";
	else $_("submenu").style.left=(mR+1)+"px";
	Main.ShowMenuPos(submenuSelect,true);
}
function subMenuEnter(){
	if(subMenu.length>0) {
		if(typeof subMenu[submenuSelect]["cmd"] == "function") {
			console.log(subMenu[submenuSelect]);
			Main.ShowMenuPlay(subMenu[submenuSelect]["cmd"],subMenu[submenuSelect]["args"]);
		}
		else if(subMenu[submenuSelect]["cmd"]=="cmdSetSorting"||subMenu[submenuSelect]["cmd"]==""||subMenu[submenuSelect]["cmd"]=="cmdAudioV"||subMenu[submenuSelect]["cmd"]=="cmdMove"){
			Menu[menuSelect][3]=subMenu[submenuSelect]["opt"];
			console.log(Menu[menuSelect]);
			Main.ShowMenuPlay(subMenu[submenuSelect]["cmd"]);
		}
		else Main.ShowMenuPlay(subMenu[submenuSelect]["cmd"]);
	}
	else {
		console.log(Menu[menuSelect]);
		Main.ShowMenuPlay(Menu[menuSelect][2],Menu[menuSelect][3]);
	}
}



var mB64={
	b64_table:	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-/=",
	keyCharAt:function(key, i) {
		if(key.length)	return key.charCodeAt( Math.floor(i % key.length) );
		else return 0;
	},
	ToNum: function(a){
		var c=this;
		var n = 0,b=64;
		var mas = c.b64_table.slice(0,b);
		a = String(a);
		for(var i = 0;i < a.length;i++){
			n = n +(mas.indexOf(a.substr(a.length-i-1,1))*Math.pow(b,i));
		}
		return n;
	},
	ToStr: function(a){
		var c=this;
		var s = "",cc=64;
		var mas = c.b64_table.slice(0,cc);
		while(a > 0){
			s = String(s) + mas[a%cc];
			a = Math.floor(a/cc);
		}
		return s.split("").reverse().join("");
	},
	encrypt: function(text){
		var c=this;
		try{			
			console.log("origlen="+text.length);
			//var x1=encodeURIComponent(text).length;		
			var key= gV(gnxu.split("|")[0].split("="),1);
			
			text=_.map(text, function(co, i) {
			      var h1= co.charCodeAt(0) ^ c.keyCharAt(key, i);
			      if(h1<64*64){
						 var n1=Math.floor(h1/64);
						 var n2=h1%64;
						 var enc=c.b64_table.charAt(n1)+c.b64_table.charAt(n2);
					 }
					 else {
						 enc="="+c.ToStr(h1)+"=";
					 }
			      return enc;
		    });
			text=text.join("");
			
			//console.log("key="+key+" coeflen="+text.length+"/"+text.length/x1);
		  	return text;
		}
		catch(e){
			console.log(e);
			Main.popUp("Error join DATA! "+e.message,2000);
			return text;
		}
	},
	decrypt: function(text,key){
		var c=this;
		if(key==null) key=gV(gnxu.split("|")[0].split("="),1);
		//console.log("key="+key);
		var i=0,res="",num=0;
		while(i< text.length){
			var h1=text.charAt(i++);
			var h2=text.charAt(i++);
			var e="";
			if(h1=="="){
				e+=h2;
				while(i<text.length && text.charAt(++i)!="="){
					e+=text.charAt(i);
				}
				i++;
			}
			else e=h1+h2;
			e=c.ToNum(e);
		    var code = c.keyCharAt(key, num) ^ e;
			//console.log(e+"="+code+" "+String.fromCharCode(code));
		    res+=String.fromCharCode(code);
		    num++;
		}
		return res;		
	}
	
}




function testenc(){	
	var k=allfs,g="";
	for(var i in k){
		var s=Main.readFile(k[i]);
		for(var j=0;j<10;j++) g+=s+"[-..-]";
	}
	var runtime=Date.now();
	for(var j=0;j<3;j++){
		var s=mB64.encrypt(g);
	}
	
	runtime=Date.now()-runtime;
	console.log("render ="+runtime+" msec "+(runtime/3)+"per len="+g.length);
	console.log(s);
}


function autoexport(m){
	if(gV(m)=="user") var wuser=1;
	else wuser=0;
	if(wuser&&user==null) return;
	var xhr=uHelper.create("directnoheader");
	xhr.parse = function(s){
		if(wuser){
			statusbar("sync user data ok");
			var data=JsonParse(gV(s));
			if(data!=null) allTimes=JsonParse(data["times"]);
		}
		else if(s.indexOf(".frk")>0){
			statusbar("sync settings data ok");
			wchanged=0;		
			statusbar("off");			
			if(m=="timer") return;
			else if(m=="store"){
				if(is_tizen) document.location="http://smart.obovse.ru/?do=forktizen";
				else document.location="http://smart.obovse.ru/?do=fork";
			}
			else setTimeout("closeapp();",1000);
		}
		else {
			Main.inf("Ошибка сохранения данных на сервере! "+s,2500);
		}
	}
	if(wchanged){
		var g="";
		if(wuser) {
			var k=["glstart","bookmarks","history","zakladki.xml","zakladkiFilms.xml","zakladkiIPTV.xml","zakladkiSerials.xml","storage","times","settings","","","",""];
			for(var i=0;i<oInset.length;i++) k.push("url"+i);
		}
		else k=allfs;
		for(var i in k){
			var s=Main.readFile(k[i]);
			g+=s+"[-..-]";
		}
		xhr.getI("/browseraccount/?do=fexport&rev=4&"+(wuser?"v=user":"mode=auto")+"#POSTs="+ mB64.encrypt(g));		
	}
	else xhr.parse("ok.frk");
}
var autoimpok=0;
function autoimport(u,c){
	var xhr=uHelper.create("directnoheader");
	var key=gV(gnxu.split("|")[0].split("="),1);
	xhr.parse = function(s){
		s=mB64.decrypt(gV(s),key);		
		console.log(s);
		if(c==null){
			if(autoimpok) return;
			autoimpok=1;
			var x=s.split("[-..-]");
			if(x.length<3) Main.popUp("<font color=red>_FPError download data, load local settings_!</font>",1500);
			else{
				var g=0;
				for(var i=0;i<x.length&&i<allfs.length;i++){
					Main.writeFile(allfs[i], x[i]);
					g+=x[i].length;
				}
				loadinfo("_FPSize data_ "+g+" _FPBait_!");
				autoimpok=2;				
			}
			Main.Onload("sync");
		}
		else{
			if(c.canceled) {
				console.log("canceled res o");
				return;
			}
			var x=s.split("[-..-]");
			if(x.length<3) {
				Main.inf("Error format import file!",2500);
				is_loadpage(-1);
			}
			else{
				var g='';
				for(var i=0;i<x.length&&i<allfs.length;i++){
					if(allfs[i]=="storage") continue;
					if(allfs[i]=="settings") {
						var xx=JsonParse(x[i]);
						if(xx != null){
							xx["ts"]=0;
							xx["name"]=Main.GL["name"];
							x[i]=JsonSerialize(xx);
							
						}
						console.log(x[i]);
					}
					Main.writeFile(allfs[i], x[i]);
					statusbar("write "+allfs[i]+" ("+x[i].length+"byte)","link");
				}
				statusbar("Иморт завершен","link");
				Main.popUp("Перезагрузите приложение!");
				Main.writeFile("ts","0");
				Main.writeFileC("ts","0");
				if(uaJ!="mag"){
					document.location.reload();
					location.reload();
				}
			}
		}
	}
	if(u==null) u="/browseraccount/?do=fimport&v=auto&rev=4";
	xhr.getI(u);
}
var wlistRewrite=false;
var allfs=["glsearch","glstart","history","settings","epg_set","url0","url1","url2","url3","url4","url5","url6","url7","urlInset","searches","enteres","zakladki.xml","zakladkiSerials.xml","zakladkiFilms.xml","zakladkiIPTV.xml","times","vk_audio_pl","vk_audio_sel","vk_pl_url","bookmarks","lic","mlang","ordered","xr","url8","url9","storage","lastdata","datas","mf","url10","url11"];
Main.ShowMenuPlay= function(cmd,opt){
	console.log(cmd+" opt="+opt);
	if(cmd=="selfbookmark"){
		console.log($_("selfbookmarkimg").src);
		if($_("selfbookmarkimg").src==_img("_ST_select_all.png")) {
			selfbookm=false;
			$_("selfbookmarkimg").src=""+_img("_ST_1px.png")+"";
		}
		else {
			selfbookm=true;
			$_("selfbookmarkimg").src=_img("_ST_select_all.png");
			Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> Может значительно увеличиться время запуска закладки! Адрес закладки будет всегда самообновляться с этого плейлиста! ", 3500);
		}
		
		return;
	}
	
	if($_("vk").style.display!="none"){
		$_("vk").style.display="none";  
		Main.inputId="";
		$_("main").style.display="block";
		handler="menu";
	}
	closeSubMenu();
	$_("MenuCh").style.display="none";
	if(typeof cmd == "function"){
		if(!cmd(opt)){
			$_inner("MenuCh","");
			handler="menu";
			oInset[insetActive].focused();
		}
		return;
	}
	var curPage=gP();
	var ch=curCh();
	wlistRewrite=false;
	switch(cmd){
	case "cmdGoURL":
		handler="menu";
		oInset[insetActive].navigate(Menu[menuSelect][3]);
	break;	
	case "cmdMail":
		handler="menu";
		setSelect(0);
		oRequestUrl("cmdmail");
	break;
	case "cmdMenuSettings":
		Main.ShowMenu('topmenu');
	break;
	case "cmdOpenStart":
		handler="menu";
		setSelect(0);
		gotoStart();
	break;
	case "cmdRewrite":
	wlistRewrite=true;
	Main.PlayChannel();
	break;
	case "cmdOpenInsetClose":
		insetCount++;
		insetSelect=insetCount-1;
		oInset[insetSelect]=oldinset;
		playInset();
		handler="menu";
	break;
	case "cmdClearprov":
		Main.writeFile(Menu[menuSelect][3], "");
		payd={};
		handler="menu";
		tmf();
	break;
	case "cmdSetIcon":
		if(Menu[menuSelect][3]!="cancel"){
			if(submenuSelIcon["playlist_url"].indexOf("bookmarks/")==0&&!selIconstart){
				xhr_bookmark(submenuSelIcon["playlist_url"],cmd,Menu[menuSelect][3]);
			}
			else{
				var t=getVars("start");
				t.fav[submenuSelIcon["id"]]["logo_30x30"]=Menu[menuSelect][3];
				setVars("start", t);
				$_("vk").style.display="none";  
				Main.inputId="";
				handler="menu";
				if(is_start()) page_rs({"src":"_reload"});				
			}
		}
		submenuSelIcon={};
		handler="menu";
	break;	
	case "cmdSelIcon":
		if(is_start()) selIconstart=true;
		else selIconstart=false;
		submenuSelIcon=ch;
		submenuSelIcon["selicon"]=true;
		handler="menu";
		subMenu=[];
	break;	
	case "cmdUrlIcon":
		VK.open({title:"_FPEnterURLicon_",value:curCh("logo_30x30"),oncomplete:function(c){
				if(is_start()){
					var t=getVars("start");
					t.fav[c.pq.el["id"]]["logo_30x30"]=c.str;
					setVars("start", t);
					c.close();
					gA().reload();
				}
				else if(c.pq.el["playlist_url"].indexOf("bookmarks/")==0){
					xhr_bookmark(c.pq.el["playlist_url"],cmd,c.str);
				}
				return 1;	
			}
		});		
	break;
	case "cmdEditUrl":
		console.log((curCh("playlist_url")||curCh("stream_url")));
		VK.open({title:"_FPEnter URL_",value:(curCh("playlist_url")||curCh("stream_url")),oncomplete:function(c){
				if(is_start()){
					var t=getVars("start");
					var el=t.fav[c.pq.el["id"]];
					if(el["stream_url"]) el["stream_url"]=c.str;
					else el["playlist_url"]=c.str;
					setVars("start", t);
					c.close();
					gA().reload();
				}
				else return 1;	
			}
		});
	break;
	case "cmdRename":
		if(is_start()) selIconstart=true;
		else selIconstart=false;
		VK.open({title:"_FPEnterTitle_",value:curCh("title").replace(/<.*?>/g,""),oncomplete:function(c){
				if(c.str=='') return;
				if(is_start()){
					var t=getVars("start");
					t.fav[c.pq.el["id"]]["title"]=c.str;
					setVars("start", t);
				}
				else if(gV(c.pq.el,"playlist_url").indexOf("bookmarks/")==0){
					xhr_bookmark(c.pq.el["playlist_url"],cmd,c.str);
				}
				else if(gP("XML_URL").indexOf("bookmarks/")==0){
					xhr_bookmark(gP("XML_URL"),"bookmarkRename",c.str);
				}
				else if(gP("XML_URL").indexOf("zakladki")==0){					
					var data=JsonParse(Main.readFile(gP("XML_URL")));				
					if(data==null) {data={}; data["cha"+"nnels"]=[];}
					else data["cha"+"nnels"][c.select]["title"]=c.str;						
					Main.writeFile(gP("XML_URL"),JsonSerialize(data));	
				}
				c.close();
				gA().reload();
				return 1;	
			}
		});
	break;
	case "cmdAudioV":
		try{
		vk_visual=1;
		console.log("vk_Visualaudio+"+Menu[menuSelect][3]);
		vk_Visualaudio(Menu[menuSelect][3]);
		handler="menu";
		}
		catch(e){
			console.log(e);
		}
	break;
	case "cmdAudioRepeat":
		vk_audioRepeat(true);
		handler="menu";
	break;
	case "cmdAudioShuffle":
		vk_audioShuffle();
		handler="menu";
	break;
	case "cmdAudio":
		handler="menu";
		showSubMenu("cmdAudio");
	break;
	case "cmdEdit":
		if(is_start()&&ch["jtvname"]=="-1"){
			
		}
		handler="menu";
		showSubMenu();
	break;
	case "Bookmarks":
		handler="menu";
		showSubMenu("Bookmarks");		
	break;
	case "cmdSorting":
		handler="menu";
		showSubMenu("cmdSorting");		
	break;	
	case "cmdMoveBookmarks":
		handler="menu";
		showSubMenu(cmd);		
	break;
	case "cmdRemoteUpdate":
		handler="menu";
		updateRemote();
		break;

	case "cmdTranslate":
		handler="menu";
		Main.GL["lang"];
		var k=insetIn(-1, "get", "title")+"[-|-]";
		for(var i=0;i<curPage.channels.length;i++){
			k+=curPage.channels[i]["title"]+"[-|-]";
			k+=curPage.channels[i]["description"]+"[-|-]";
		}
		statusbar("translate page to "+Main.GL["lang"]+"      ", "translate");
		UrlRequestPost("http://"+server2+"/smarttv/api.php?do=translatepage&format=html&lang="+Main.GL["lang"],"k="+encodeURIComponent(k), "translatepage");
	
	break;
	case "cmdInsetBlock":
		oInset[insetActive].put("b",!oInset[insetActive].get("b"));
		handler="menu";
		
	break;
	case "cmdInsetStart":
		if(insetIn(-1, "get", "a")=="") {
			for(var i=0;i<insetCount;i++) { 
					if(insetIn(-1, "get", "a",null,i)=="1") insetIn(-1, "put", "a","",i);			
			}
			insetIn(-1, "put", "a","1");
			insetIn(-1, "put", "b","1");
			if(!Main.GL['recovery']){
				Main.popUp("_FPUdalenaGrupa_: _FPStartovoeMenu_");
				Main.GL['recovery']=1;
				Main.writeFile("settings",JsonSerialize(Main.GL));
			}
		}
		else insetIn(-1, "put", "a","");
		handler="menu";
		
	break;
	case "cmdCancel":
		handler="menu";
	break;
	case "cmdReset":
		oRequestUrl("cmdreset");
		break;
		case "cmdGroup":
			handler="menu";
			OpenUrl({"title":"_FPCategorys_","playlist_url":gP("XML_URL").split("#CAT=")[0]+"#CAT=LISTCATS"});
		break;
		case "cmdSetSorting":
			if(Main.GL['sortiptv']!=3){
				confirmed.create("_FPSortirovka_ IPTV: "+shint(10+parseInt(Main.GL['sortiptv']))+"<br>_FPEnabling can slow opening iptv lists_","Enabled?");
				confirmed.fun0=function(){
					Main.GL['sortiptv']=3;
					Main.writeFile("settings",JsonSerialize(Main.GL));
					
				};
				return;
			}
			var s=Main.readFile("ordered");
			if(s=="") ordered={};
			else ordered=JsonParse(s);
			if(ordered==null) ordered={};
			var nm=ord_id();
			
			if(typeof ch["origsel"]!=undefined&&ch["origsel"]!=undefined) origsel=ch["origsel"];
			else origsel=getSelect();
			if(typeof ordered[nm]=="undefined") ordered[nm]={};
			if(typeof ordered[nm][origsel]=="undefined") ordered[nm][origsel]=0;
			opt=parseInt(Menu[menuSelect][3]);
			if(opt==0) ordered[nm][origsel]=0;
			else ordered[nm][origsel]+=opt;
			if(ordered[nm][origsel]==0) delete ordered[nm][origsel];
			Main.writeFile("ordered", JsonSerialize(ordered));	
			handler="menu";
			console.log("gP().ordchannels");
			console.log(gP().ordchannels);
			gP().channels=reordered(JsonParse(JsonSerialize(gP().ordchannels)));
			old_s=getSelect();
			gP().renderChannels(old_s,"update");
		break;
		case "cmdGlUp":
			Main.changeSettings(ch["playlist_url"],VK_UP);
		break;
		case "cmdGlDown":
			Main.changeSettings(ch["playlist_url"],VK_DOWN);
		break;	
		case "cmdGlDel":
			console.log(ch["playlist_url"]);
			Main.changeSettings(ch["playlist_url"],VK_GREEN);
		break;	
		case "cmdGlDef":
			Main.writeFile("glsearch","");
			Main.inf("Set default OK",1200);
			readGl();
			gA().reload();
			handler="menu";
		break;
		case "cmdStartDef":
			Main.writeFile("glstart","");
			Main.inf("_FPSetDefaultStartMenu_ OK",1200);
			gA().reload();
			handler="menu";
		break;
		case "cmdToStart":
			function caddtostart(m){
				var ch=JsonParse(JsonSerialize(m));			
				if((gV(ch,"playlist_url").indexOf("no_save")>0||gV(ch,"stream_url").indexOf("no_save")>0)&&gP("XML_URL").indexOf("http")==0) {				
					Main.inf("_FPCopied denied by author playlist_! "+ch["title"],2500);
					handler="menu";				
				}
				else{
					var obj=cleanCh(ch);
					console.log("add to start");
					console.log(obj);
					var t=getVars("start");
					t.fav.push(obj)
					console.log(t);
					setVars("start",t);
					Main.inf("_FPDobavlenoV_ _FPStartovoeMenu_ "+obj["title"],1200);
				}
			}
			var s=Main.readFile("glstart");
			if(s.indexOf("{")!==0){
				var favlist=[];
				var fch=readSt();
				for(var i in fch){
					if(gV(fch[i],"source")=="fav") favlist.push(gV(fch[i]));
				}
			}
			if(favarray!=null) caddtostart(favarray);
			else if(getSelect()<0){
				ch={};
				ch["playlist_url"]=oInset[insetActive].get("url");
				ch["title"]=oInset[insetActive].get("title");
				ch["logo_30x30"]=oInset[insetActive].get("img");
				ch["parser"]=oInset[insetActive].get("p");
				caddtostart(ch);
			}
			else{
				markedObj.entries(function(m,n){
					caddtostart(m);
				});
				markedObj.cancel();
			}
			handler="menu";
			if(is_start())oInset[insetActive].reload();
			else oInset[insetActive].focused();
			favarray=null;
		break;
		case "cmdDelFromStart":
			
			t=getVars("start");
			markedObj.entries(function(ch,n){
				console.log(ch);
				if(ch["playlist_url"]=="searchEngines"){
					Main.inf("Этот пункт нельзя удалить!",1200);
				}
				else if(gV(ch,"source")=="fav"){
					t.fav.splice(ch["id"],1);
					setVars("start", t);
					Main.inf("Удалено из Избранное ("+ch["title"]+")",1500);
				}
				else if(gV(ch,"source").match(/(usertop)/)){
					delete userTop[ch["playlist_url"]];
					Main.inf("Удалено из истории адрес сайта ("+ch["title"]+")",1500);
				}
				else if(gV(ch,"source").match(/(top|third|service)/)){
					if(typeof t.hidetop=="undefined") t.hidetop={};
					t.hidetop[ch["playlist_url"]+ch["stream_url"]]=1;
					setVars("start", t);
					Main.inf("Скрыто адрес сайта ("+(ch["title"]||ch["display_title"]||ch["playlist_url"])+")",1500);
				}
			});	
			markedObj.cancel();
			handler="menu";
			oInset[insetActive].reload();
		break;
		case "cmdNewInset":
			setSelect(0);
			newInset(0);
			handler="menu";			
		break;
		case "cmdNewInsetPriv":
			setSelect(0);			
			newInset(1);
			Main.popUp("Ваши действия в режиме инкогнито будут недоступны другим пользователям этого устройства. Однако закладки сохранятся.<br>В ForkPlayer не будет сохраняться следующая информация:<br>история просмотров; файлы cookie и данные сайтов;сведения, которые вы указываете в формах.",2500);
			handler="menu";
		break;
		case "cmdSetWeather":
			gP().XML_URL=cmd;
			var data={"playlist_name":""};
			data["chan"+"nels"]=[];
			for(var i=0;i<gs.count;i++) {
				if(gs.url[i]["title"]=="") {
					var ttl=gs.url[i]["url"].split("/");
					gs.url[i]["title"]=ttl[ttl.length-1].split(".")[0];
				}
				var x=(gs.url[i]["show"]=="1")?"<font color=green>_FPVkl_</font>":"<font color=red>_FPOtkl_</font>";
				data["chan"+"nels"].push({"logo_30x30":gs.url[i]["logo"],"title":gs.url[i]["title"]+" "+x,"playlist_url":"setGlSearch"});
			}
			handler="menu";
			Main.getChannels(data);
		break;
		case "cmdSearch":
			handler="menu";
			oInset[insetActive].navigate("about:yoursearchEngines|"+ch["title"]);
			return;
			
		break;
		case "cmdFlash":
			Main.PlayChannel(Menu[menuSelect][3]);
		break;
		case "cmdUp":
			handler="move";
			return;
		break;
		case "":
			curPage=gP();
			if(getSelect()==-1){
				if(insetIn(-1, "get", "url").indexOf("no_save")>0) {
					Main.inf("_FPCopied denied by author playlist_!",2500);
					handler="menu";
					return;
				}
			}
			if(gP("XML_URL").indexOf("no_save")>0) {
				Main.inf("_FPCopied denied by author playlist_!",2500);
				handler="menu";
				return;
			}
			try{
			if(opt!=null) var n=opt
			else n=Menu[menuSelect][3];
			console.log("N="+n);
			if(n!="bookmarks/toolbar"){
				lastBookm["url"]=n;
				lastBookm["title"]=Main.GL[n];
				lastBookm["logo_30x30"]="";
			}
			var pl_title=Main.GL[n];
			pl_title=Main.GL[n];
			if(n.indexOf("bookmarks/")==0){
				var s="";
			}
			else{
				s=Main.readFile(n);
			}
			var data=JsonParse(s);			
			if(data==null) {data={}; data["cha"+"nnels"]=[];}
			if(!curPage.is_mark) {curPage.is_mark_array={};curPage.is_mark_array[getSelect()]="1";}
			var count=0;
			for(var i=curPage.channels.length-1;i>=0;i--) {
				if(curPage.is_mark_array[i]=="1"||getSelect()<0) {
					if(favarray!=null) var ch=favarray;
					else if(getSelect()<0){
						ch={};
						ch["stream_url"]="";
						ch["playlist_url"]=oInset[insetActive].get("url");
						ch["title"]=oInset[insetActive].get("title");
						ch["logo_30x30"]=oInset[insetActive].get("img");
						ch["parser"]=ch["parser_orig"]=oInset[insetActive].get("p");
					}
					else ch=JsonParse(JsonSerialize(curPage.channels[i]));
					console.log(ch);
					if(selfbookm){
						ch["stream_url"]="md5hash";
						var title=ch["title"];
						if(title.indexOf("<div")==0){
							title=title.match(/.*nowrap;'>(.*?)</)[1];
						}
						ch["parser"]=gP("XML_URL")+"|selfReNewBookmark|"+title;
					}
					if((ch["playlist_url"]+ch["stream_url"]).indexOf("no_save")>=0) Main.inf("_FPCopied denied by author playlist_!",2500);
					else if(s.indexOf(ch["playlist_url"]+ch["stream_url"])!=-1&&ch["parser"]==""){
						Main.inf(ch["title"].substr(0,15)+" - _FPZaklUzheEst_ "+pl_title, 1000);				
					}
					else{
						var obj=cleanCh(ch);
						if(n.indexOf("bookmarks/")==0) {
							xhr_bookmark(n,"add",obj,count++);
							if(n=="bookmarks/addnew") break;
						}
						else{
							data["cha"+"nnels"].unshift(obj);
							
							Main.writeFile(n,JsonSerialize(data));
							showMem();
							Main.inf("_FPDobavlenoV_ "+pl_title, 1000);
						}
					}
					if(getSelect()<0) break;
				}
			}
			
			}
			catch(e){console.log(e);}
			favarray=null;
			curPage.is_mark=false;
			oInset[insetActive].focused();
			handler="menu";
			
		break;
		case "cmdMove":
			try{
			var n=Menu[menuSelect][3];
			var pl_title=Main.GL[n];
			var s=Main.readFile(n);
			if(!curPage.is_mark) {curPage.is_mark=true;curPage.is_mark_array={};curPage.is_mark_array[getSelect()]="1";}
			
			if(n.indexOf("bookmarks/")!=0) {
				var dataTo=JsonParse(s);
				if(dataTo==null) dataTo={"channels":[]};
			}
			if(gP("XML_URL").indexOf("bookmarks/")!=0) var data=JsonParse(Main.readFile(gP("XML_URL")));
			
			for(var i=0;i<curPage.channels.length;i++) {
				if(curPage.is_mark_array[i]=="1") {
					if(n.indexOf("bookmarks/")==0) {
						xhr_bookmark(n,"add",curPage.channels[i]);
					}
					else dataTo["cha"+"nnels"].unshift(curPage.channels[i]);
				}
			}
			var k=0;
			var ln=curPage.channels.length;
			for(var i=0;i<ln;i++) {
				if(curPage.is_mark_array[i]=="1") {
					if(gP("XML_URL").indexOf("bookmarks/")==0){
						xhr_bookmark(gP("XML_URL"),"cmdDel",(i-k));
					}
					else data["chan"+"nels"].splice(i-k,1);
					k++;
				}
			}
			if(n.indexOf("bookmarks/")!=0) Main.writeFile(n,JsonSerialize(dataTo));
			if(gP("XML_URL").indexOf("bookmarks/")!=0) Main.writeFile(gP("XML_URL"),JsonSerialize(data));
			if(n.indexOf("bookmarks/")!=0) Main.inf("_FPPeremV_ "+pl_title, 1000);
			curPage.is_mark=false;		
			}
			catch(e){console.log(e);}
			handler="menu";	
			oInset[insetActive].reload();
		break;
		case "cmdDel":
			var n=gP("XML_URL");
			if(getSelect()==-2) n="bookmarks/toolbar";
			console.log("del from "+n);
			var data=JsonParse(Main.readFile(n));
			if(curPage.is_mark){
				var k=0;
				var ln=curPage.channels.length;
				var count=0;
				for(var i=0;i<ln;i++){
					if(curPage.is_mark_array[i]=="1") {					
						if(gP("XML_URL").indexOf("bookmarks/")==0){
							if(n=="bookmarks/extbookm"){
								setTimeout('xhr_bookmark("bookmarks/extbookm","cmdDel",'+i+');',++count*100);
							}
							else xhr_bookmark(n,"cmdDel",i-k,count++);
						}
						else data["chan"+"nels"].splice(i-k,1);
						k++;
					}
					
				}
				curPage.is_mark=false;
			}
			else {
				if(n.indexOf("bookmarks/")==0) {
					xhr_bookmark(n,cmd,getSelect());
				}
				else data["chan"+"nels"].splice(getSelect(),1);
			}
			handler="menu";
			
			if(n.indexOf("bookmarks/")==0) {				
				gA().replace(data["chan"+"nels"]);				
			}
			else{
				Main.writeFile(n,JsonSerialize(data));		
				gA().replace(xhr_bookmark(n).channels);
				Main.inf("Удалено!", 1000);	
			}
		break;
		case "cmdClearHistory":
			console.log("clear hist");
			Main.writeFile("history","");
			historyObj=[];
			Main.inf("_FPIstOchishena_!", 1000);
			handler="menu";
			oInset[insetActive].reload();
		break;
		case "cmdClearhistsearch":
			Main.writeFile("searches","");
			Main.inf("_FPIstOchishena_!", 1000);
			curPage.channels=[];
			handler="menu";
			oInset[insetActive].focused();
		break;
		case "cmdClearhisturl":
			Main.writeFile("enteres","");
			Main.inf("_FPIstOchishena_!", 1000);
			curPage.channels=[];
			old_url=Math.random();
			handler="menu";
			oInset[insetActive].focused();
		break;
		case "cmdForkStore": 
			if(user!=null){
				autoexport("user");
			}
			if(TS==1){
				autoexport("store");
			}
			else {
				if(is_tizen) document.location="http://smart.obovse.ru/?do=forktizen";
				else document.location="http://smart.obovse.ru/?do=fork";
			}
		break;
		case "cmdlaunchFullScreen": 
			launchFullScreen(document.getElementsByTagName('body')[0]);
		break;
		case "cmdExit":			
			handler="menu";
			if(TS==1){
				autoexport("user");
				autoexport();
				setTimeout("closeapp();",2000);
			}
			else if(user!=null){
				autoexport("user");
				setTimeout("closeapp();",2000);
			}
			else closeapp();
		break;
		default:
			handler="menu";
		break;
	}
};
function stmot(s){
	if(s==60) return "60s (_FPOtkl_)";
	else return s+"s";
}
function shint(s,s2){
	if(s2!=null){
		if(s2=="p"){
			if(s=="") return "_FPOtkl._";
			else return s.replace(/./g,"*");
		}
		if(s2=="a"){
			if(s==0) return "_FPOtkl._"; 
			if(s==1) return "_FPVkl._ (auto)";
			if(s==2) return "_FPVkl._ (Audio _FPpleer_)";
			if(s==3) return "_FPVkl._ (Html5 _FPpleer_)";
			if(s==4) return "_FPVkl._ (Media _FPpleer_)";
		}
		if(s2==7){
			if(s==0) return "_FPOtkl._"; 
			else return "#"+s;
		}
		if(s2=="1") return "FS";
		else return "CXZ";
	}	
	if(s==12) return "_FPVkl._ (Rus - Eng)"; 
	else if(s==11) return "_FPVkl._ (Eng - Rus)"; 
	else if(s==13) return "_FPVkl._ (_FPManually_)"; 
	else if(s==3) {
		if(Main.GL["remoteip"]=="") var ds="_FPEnter_ IP:PORT";
		else ds=Main.GL["remoteip"];
		return "_FPManually_ "+ds;
		
	}
	else if(s==2) return "_FPAuto_"; 
	else if(s==1) return "_FPVkl._"; 
	else if(s==0||s==10||s==20||s==40||s=="") return "_FPOtkl._"; 
	else if(s==21) return "_FPTolko_ IPTV"; 
	else if(s==22) return "_FPDlyaVsV_"; 
	else if(s==30) return "_FPLocal_"; 
	else if(s==31) return "_FPOn Server_";
	else if(s==32) return "_FPOtkl_"; 
	else if(s==41) return "_FPPercent_"; 
	else if(s==50) return "_FPAuto_"; 
	else if(s>50&&s<70) return "_FPServer_ "+(s-50); 
	else if(s==70) return "_FPpoumolch_";       
	else if(s==71) return "V"+"K_RED";         
	else if(s==72) return "V"+"K_GREEN";         
	else if(s==73) return "V"+"K_YELLOW";         
	else if(s==74) return "V"+"K_BLUE";         
	else if(s==75) return "V"+"K_LEFT (только в списках)";        
	else return s;
}
Main.Edit=function(n,cmd){
	console.log(n);
	var curPage=gP();
	var select=getSelect();
	if(is_start(n)){
		console.log(curPage.channels);
		console.log("move start "+getSelect());
		var ch=curCh();
		var oldselect=getSelect();
		if(cmd=="up") oInset[insetActive].posStart(0,-1);
		else if(cmd=="down") oInset[insetActive].posStart(0,1);
		else if(cmd=="left") oInset[insetActive].posStart(-1,0);
		else if(cmd=="right") oInset[insetActive].posStart(1,0);
		if(curPage.channels[oldselect]["source"]!="fav"||curCh()["source"]!="fav"){
			oInset[insetActive].focused(oldselect);
			Main.popUp("_FPMove only Favorites_!", 1000);
			return;
		}
		if(getSelect()<0) setSelect(0);
		if(oldselect!=getSelect()){
			console.log("move add");
			var t=getVars("start");
			var tmp=t.fav[curPage.channels[oldselect]["id"]];
			t.fav[curPage.channels[oldselect]["id"]]=t.fav[curCh()["id"]];
			t.fav[curCh()["id"]]=tmp;
			setVars("start", t);
			handler="menu";
			curPage.channels=getVars("start").channels;
			gA().replace(curPage.channels);
			handler="move";
			return;
		}	
		
	}
	var data=xhr_bookmark(n),sel=null;
	if(cmd=="up") var selnew=select-1;
	else if(cmd=="down") selnew=select+1;
	else if(cmd=="left") selnew=select-10;
	else if(cmd=="right") selnew=select+10;
	else selnew=null;
	if(selnew!=null){
		if(selnew<0) selnew=data["channels"].length-1;
		else if(selnew>data["channels"].length-1) selnew=0;
		if(selnew!=select){
			var x=data["channels"][select];
			data["channels"][select]=data["channels"][selnew];
			data["channels"][selnew]=x;
			xhr_bookmark(n,"update",data);
			setSelect(selnew);			
			gA().replace(data["channels"]);
		}
	}
	
};

function FgetSetting(n,y){
	var res=0;	
	if(s.substr(12,1)=="1"){
		if(n!=12&&n!=6) res=1;
	}
	if(y==null) return res;
	else if(y==1) return ["Да","Нет"][res];
	else if(y==0) return ["Нет","Да"][res];
	else return y[res];
}

function FsetSetting(n,v){
	var d=FgetSetting(n);
	if(v==null) {if(++d>1) d=0;}
	else d=v;
	var s="";
	for(var i=0;i<15;i++){
		if(i==n) s+=String(d);
		else s+=String(FgetSetting(i));
	}
	Main.GL["fs"]=s;
	Main.writeFile("settings",JsonSerialize(Main.GL));
}

function set_epg(epg_region){
	console.log("set epg");
	var ch=curCh();
	var data={"title":ch["title"]+ "EPG"};
	if(ch["title"].indexOf("<div")==0&&ch["description"]!=null) var tl=ch["description"].substr(0,ch["description"].indexOf("<br"));
	else tl=ch["title"];
	if(gP("XML_URL").indexOf("?list=")>0){
		tx=unescape(gP("XML_URL").split("?list=")[1]);
	}
	else tx=gP("XML_URL");
	data["chan"+"nels"]=[{"logo_30x30":"","title":"_FPSteret_","stream_url":"setEpg|-"+tl+"|-"+tx+"|-"}];
	if(gV(epg_region)==""){
		epg_tl=tl;
		epg_tx=tx;
		data["chan"+"nels"].push({"logo_30x30":"","playlist_url":"cmdEpgRegionmain","title":"UA, RU, BY"});
		for(j in JtvEF){
			data["chan"+"nels"].push({"logo_30x30":"","playlist_url":"cmdEpgRegion"+j,"title":j.toUpperCase()});
		}
	}
	else {
		if(epg_region=="main") JtvArr=JtvE;
		else JtvArr=JtvEF[epg_region];
		for(var i in JtvArr){
			data["chan"+"nels"].push({"logo_30x30":"http://"+getJserv()+"/common/img/"+i+".png","description":"EPG CODE: "+i,"jtvname":i,"title":(i.indexOf(".")>0)?JtvArr[i]+"."+i.split(".")[1]:JtvArr[i],"stream_url":"setEpg|-"+epg_tl+"|-"+epg_tx+"|-"+i+"|-"+epg_region});
		}
	}		
	handler="menu";
	OpenUrl(data,gP("XML_URL")+"#epg");
}
var copyUsb="",copyUsbNames="",copyUsbMode=0;
Main.ShowMenu= function(m,menu){
	menuSelect=0;
	if(m==null) m="";
	Menu=Array();
	var curPage=gP();
	var ch=oInset[insetActive].curCh();
	if(menu!=null) ch={"menu":menu,"playist_url":""};
	console.log(ch);
	if(m=="topmenu"){
		var dop="";
		if(user==null) dop="_FPProfile_<br><span style='font-size:70%;color:#d1d1d1;padding-left: 29px;'>_FPSign in to sync browser data across devices_</span>";
		else { 
			var dop="_FPProfile_ "+user["login"]; 
			
			if(gV(timestamp)<3)	dop+="<br><span style='font-size:70%;padding-left: 29px;color: #ff9800; padding-left: 29px; font-weight: bold;'>_FPДля Вас есть информация в Профиле_</span>";
				
		}
		Menu.push(Array(menuSelect++, dop , function(){oInset[insetActive].navigate("/browseraccount/");}));
		Menu.push(Array(menuSelect++, "_FPNew inset_", "cmdNewInset"));
		Menu.push(Array(menuSelect++, "_FPNew private inset_", "cmdNewInsetPriv"));
		Menu.push(Array(menuSelect++, "_FPNastrGlPoisk_", "cmdGoURL", "about:configsearch"));
		Menu.push(Array(menuSelect++, "_FPNastroiki_", "cmdGoURL","about:settings"));
		//Menu.push(Array(menuSelect++, "_FPMoiUvedoml_", "cmdMail"));		


		Menu.push(Array(menuSelect++, "Контакты и Условия использования", "cmdGoURL", "about:info"));
		
		
		//Menu.push(Array(menuSelect++, "", "cmdGoURL", "about:history"));	
		Menu.push(Array(menuSelect++, "_FPZakladki_ / _FPIstoriya_ / Сохраненные страницы", "cmdGoURL","about:favorites",_img("_ST_zakl.png")));
		//Menu.push(Array(menuSelect++, "_FPVneshnie_ _FPzakladki_", "cmdExtopen"));
		tts="_FPVijtiV_ Fork Store";
		if(is_tizen)  tts+=" (HTML5)";
		if(uaJ!="mag"&&uaJ!="dune"&&!is_tizen&&platform!="android-device") Menu.push(Array(menuSelect++, tts, "cmdForkStore"));
		Menu.push(Array(menuSelect++, "_FPEXIT_", "cmdExit"));
	}
	else if(m=="favmenu"){
		if(gP("SEARCH_TEMPL")!=""){
			var ex=exingl(gP("SEARCH_TEMPL"));
			if(ex>=0){
				Menu.push(Array(menuSelect++, "_FPEdit in Search engines_", function(){
					OpenUrl("about:configsearch#edit:sites:"+ex);
				}));
			}
			else {
				Menu.push(Array(menuSelect++, "_FPDobavVglob_", function(){
					try{var x=oInset[insetActive].history[oInset[insetActive].history.length-1];}catch(e){x={"title":"","img":gP("parentCh")["logo_30x30"]};}
					var ttl=x["title"]+" "+gP("parentCh")["title"];
					var u=gP("SEARCH_TEMPL");
					if(typeof gP("parentCh")["search"]=="object"){
						if(gV(gP("parentCh")["search"],"title")!="") ttl=gV(gP("parentCh")["search"],"title");
						if(gV(gP("parentCh")["search"],"icon")!="") x["img"]=gV(gP("parentCh")["search"],"icon");
						//if(gV(gP("elCh")["search"],"playlist_url")!="") u=gV(gP("elCh")["search"],"playlist_url");
						
					}
					oInset[insetActive].navigate({"playlist_url":"about:configsearch#edit:sites:new","new":{"title":ttl,"logo":x["img"],"url":u}});
				}));
			}
		}
		else{
			Menu.push(Array(menuSelect++, "_FPDobavitV_ _FPStartovoeMenu_", "cmdToStart"));		
			Menu.push(Array(menuSelect++, "_FPDobavitV_ _FPBookmark toolbar_", "","bookmarks/toolbar"));
			Menu.push(Array(menuSelect++, "_FPDobavitV_ _FPzakladki_", "Bookmarks"));
			if(lastBookm["url"]!="") Menu.push(Array(menuSelect++, "_FPDobavitV_ "+lastBookm["title"], "",lastBookm["url"]));
		}		
	}
	else if(getSelect()==-2){
		Menu.push(Array(menuSelect++, "_FPUdalit_ _FPizZakladok_", "cmdDel"));
	}
	else if(getSelect()==-1&&m==""){
		if(oldinset!=null&&m!="favmenu"){
			Menu.push(Array(menuSelect++, "_FPOpen closed tab_", "cmdOpenInsetClose"));
		}
		if(insetSelect==insetActive&&!is_start()){
			if(gA().get("b"))  Menu.push(Array(menuSelect++, "_FPRazblVkl_", function(){gA().put("b","0");}));
			else Menu.push(Array(menuSelect++, "_FPZablVkl_", function(){gA().put("b","1");}));	
			if(gA().get("a")) Menu.push(Array(menuSelect++, "_FPUdIzSt_", function(){
				gA().put("b","0");gA().put("a","0");
			}));
			else Menu.push(Array(menuSelect++, "_FPUstSart_", function(){
				gA().put("b","1");gA().put("a","1");
			}));		
		}
		else if(oldinset==null) return;
	}
	else if(submenuSelIcon["selicon"]){
		if(submenuSelIcon["title"].indexOf("--")>0) var title=submenuSelIcon["title"].split("--")[1];
		else title=submenuSelIcon["title"];
		Menu.push(Array(menuSelect++, "_FPSetIconFor_ \""+title.substr(0,8)+"\"", "cmdSetIcon",curCh("logo_30x30")));
		Menu.push(Array(menuSelect++, "_FPOtmena_", "cmdSetIcon","cancel"));
	}
	else {
		if(typeof ch["menu"]=="object"){
			if(m=="onlymenu") {
				Menu=[];
			}
			for(var i in ch["menu"]){
				Menu.push(Array(menuSelect++, ch["menu"][i]["title"], function(a){
					console.log("mi="+a);
					if(curPage.is_mark) {
						curPage.is_mark=false;
						for(var j=0;j<curPage.channels.length;j++) {
							if(curPage.is_mark_array[j]=="1") {
								console.log(curPage.channels[j]["menu"][a]);	
								oInset[insetActive].navigate(curPage.channels[j]["menu"][a]);
							}
						}
					}
					else{
						console.log(ch["menu"][a]);		
						oInset[insetActive].navigate(ch["menu"][a]);
					}
				},i,ch["menu"][i]["logo_30x30"]));
			}
		}
		if(m!="onlymenu"){
			
		if(gV(ch,"playlist_url")!="cmdmenu") Menu.push(Array(menuSelect++, "_FPOpen_", function(){OpenUrl();}));
		
		if(oInset[insetActive].get("b")!="") Menu.push(Array(menuSelect++, "_FPRazblVkl_", "cmdInsetBlock"));

		if(vk_audioplayer){
			if($_("vk_audio").style.display=="block"){
				Menu.push(Array(menuSelect++, "Управление аудио", "cmdAudio"));
			}
		}
		if(gP().XML_URL.indexOf("wlist.php?id")>0) {
			Menu.push(Array(menuSelect++, "_FPRun widget_",  function(){
				confirmed.create("Open application in 1280х720","Run appliction");
				confirmed.fun0=function(){
					var u="http://obovse.ru/widget/tmp/"+ch["playlist_url"].substr(6)+"/index.html"+location.search;
					document.location=u;
				};
			}));

			Menu.push(Array(menuSelect++, "Установить с заменой", "cmdRewrite"));
			
		}
		if(curPage.channels.length>0){
			if(is_start()){
				if(gV(ch,"source")=="fav"){
					Menu.push(Array(menuSelect++, "_FPPeredvinut_", "cmdUp"));
					Menu.push(Array(menuSelect++, "_FPDeleteFromStartMenu_", "cmdDelFromStart"));
					Menu.push(Array(menuSelect++, "_FPEdit_", "cmdEdit"));				
				}
				else if(gV(ch,"source").match(/(usertop)/)){
					Menu.push(Array(menuSelect++, "Перенести в Избранные ", "cmdToStart"));
					Menu.push(Array(menuSelect++, "Удалить из истории", "cmdDelFromStart"));
				}
				else if(gV(ch,"source").match(/(top|third|service)/)){
					 Menu.push(Array(menuSelect++, "Перенести в Избранные ", "cmdToStart"));
					Menu.push(Array(menuSelect++, "Скрыть", "cmdDelFromStart"));
				}
			}
			if(chGroup.length>0){
				Menu.push(Array(menuSelect++, "_FPCategorys_", "cmdGroup"));
			}
			if(!is_start()&&gV(ch,"playlist_url").match(/^(bookmarks|zakladki)/)){
				Menu.push(Array(menuSelect++, "_FPEdit_", "cmdEdit"));
			}
			if(gP().is_iptv>2) {
				if(typeof ch["epg"]!="undefined") var t=" ("+ch["epg"]+")";
				else t=" (_FPustanovit_)";
				Menu.push(Array(menuSelect++, "ЕПГ код"+t, function(){
					set_epg();
				},null,_img("_ST_epg.png")));
			}
			if(apijsUrl!="") if(payd["user"]!="") Menu.push(Array(menuSelect++, "Выйти с аккаунта "+payd["user"], "cmdClearprov","provUser"));
			
			if(gV(ch,"stream_url")!=""&&!curPage.is_mark){
				
				
				Menu.push(Array(menuSelect++, "_FPOpen with_", function(){
					var m=[];
					for(var i in exAll) {
						m.push({"title":sPlayer[exAll[i]],"icon":_img("_ST_"+sIconPlayer[exAll[i]]),"args":exAll[i],"cmd":function(a){
							console.log("op with "+a);
							oInset[insetActive].navigate(ch,a);
							return 1;
							}});
					}
					showSubMenu(null,m);
					return 1;
				},null,null,"right"));

				if($_("titleid"+getSelect()).style.textDecoration=="line-through") var t="_FPOtmNeProsm_";			
				else t="_FPOtmProsm_";
				Menu.push(Array(menuSelect++, t, function(){
					if(ftimes==null) ftimes={};
					if (typeof ftimes[getIdent()]!="undefined") delete ftimes[getIdent()];
					else ftimes[getIdent()]=[1,1];
					Main.writeFile("times",JsonSerialize(ftimes));	
					set_times(true);
					handler="menu";
				},null,_img("_ST_cmdTimes.png")));
				
				if(is_img(ch["stream_url"])) Menu.push(Array(menuSelect++, "_FPSetFon_", function(){
					Main.writeFile("mf", ch["stream_url"]);
					FXMLPage.preStyle();
					Main.popUp("Фоном установлена ссылка:<br>"+ch["stream_url"]+"<br>Поменять фон можно в Настройках");
				}));
			}
			if(gV(ch,"search_on")!=""){
				Menu.push(Array(menuSelect++, "_FPDobavVglob_", function(){
					try{var x=oInset[insetActive].history[oInset[insetActive].history.length-1];}catch(e){x={"title":"","img":ch["logo_30x30"]};}
					var ttl=x["title"]+" "+ch["title"];
					var u=ch["playlist_url"];
					if(typeof ch["search"]=="object"){
						if(gV(ch["search"],"title")!="") ttl=gV(ch["search"],"title");
						if(gV(ch["search"],"icon")!="") x["img"]=gV(ch["search"],"icon");
						if(gV(ch["search"],"playlist_url")!="") u=gV(ch["search"],"playlist_url");
						
					}
					FXMLPage.addGl(u,null,ttl,x["img"]);
				}));
			}
			
			if(gP("XML_URL").match(/^(zakladki|bookmarks)/)){
				if(!curPage.is_mark) Menu.push(Array(menuSelect++, "_FPPeredvinut_", "cmdUp"));
				Menu.push(Array(menuSelect++, "_FPUdalit_ _FPizZakladok_", "cmdDel"));		
				Menu.push(Array(menuSelect++, "_FPPeremV_ ", "cmdMoveBookmarks"));	
			}
			
			Menu.push(Array(menuSelect++, "_FPObnovitStranicy_", function(){gA().reload();}));
			
			if(!gP("XML_URL").match(/^(about:settings)/)) {

		
				Menu.push(Array(menuSelect++, "_FPSource code_", "cmdGoURL","view-source:"+gP("XML_URL")));
				/*function(){
					var u=gP().XML_URL;
					if(u.indexOf("no_save")>0) u=u.substring(0, Math.ceil(u.length-u.length/2.5));
					var r = /\\u([\d\w]{4})/gi;
					var style={"width":"98%","height":"80%","left":css_w(10)+"px",
						"top":css_wh(10)+"px","textAlign":"left"};
					confirmed.create("<textarea id='sourcecode' style='overflow-y:scroll;width:100%;background-color:#eeeeee;color:black;height:590px;'>"+gP().source.replace(/no_save/g,"").replace(r, function (match, grp) {return String.fromCharCode(parseInt(grp, 16)); } )+"</textarea>","Исходный код страницы<div style=''>"+u+"</div>","OK",style);
					confirmed.fun0=function(){};
				}));*/
				if(curPage.is_mark) {
					Menu.push(Array(menuSelect++, "_FPMark_ _FPvse_", function(){for(var i=0;i<curPage.channels.length;i++) curPage.is_mark_array[i]=1;oInset[insetActive].focused();}));
					Menu.push(Array(menuSelect++, "_FPDese"+"lect_", function(){curPage.is_mark_array={};oInset[insetActive].focused();curPage.is_mark=0;}));	
				}
				else {
					Menu.push(Array(menuSelect++, "_FPMark_ _FPseveral_", function(){curPage.is_mark=1;OpenUrl();}));	
				}
				
				
				if(curPage.global["player"]=="inner"){}
				else{
					Menu.push(Array(menuSelect++, "_FPDobavitV_ _FPzakladki_", "Bookmarks"));
					if(lastBookm["url"]!="") Menu.push(Array(menuSelect++, "_FPDobavitV_ "+lastBookm["title"], "",lastBookm["url"]));
				}				
									
				if(gP().is_iptv>2) {
					if(gV(ch,"order")!="") var st=" (Major: "+ch["order"]+")";
					else st="";
					Menu.push(Array(menuSelect++, "_FPSorting_"+st, "cmdSorting"));
				}
				
			}
			
			Menu.push(Array(menuSelect++, "_FPDobavitV_ _FPStartovoeMenu_", "cmdToStart"));	
			
		}
		else Menu.push(Array(menuSelect++, "_FPPolnSbrosNastr_", "cmdReset"));
		if(gP("XML_URL").indexOf("about:history")!=0)
			Menu.push(Array(menuSelect++, "_FPIstoriya_ / Кеш", "cmdHistory"));		
		else Menu.push(Array(menuSelect++, "_FPOchistitIstoriyu_", "cmdClearHistory"));
		if(gP("XML_URL").indexOf("about:histurl")==0||gP("XML_URL").indexOf("about:histsearch")==0) 
			Menu.push(Array(menuSelect++, "_FPOchistitIstoriyu_", "cmdClear"+gP("XML_URL")));
			
		if(gP("XML_URL").indexOf("no_save")==-1&&gV(curPage.global,"player")!="inner") 
			Menu.push(Array(menuSelect++, "_FPSave page to cache_", function(){
				console.log("save to cache");
				if(writePrev(null,true)) Main.inf("OK!", 1200);
				else Main.inf("Error!", 1200);
				handler="menu";
			}));
		if(gP("XML_URL").indexOf("about:cache")==0) Menu.push(Array(menuSelect++, "_FPClear cache_", function(){
			Main.writeFile("prev_cache","");
			Main.inf("Cache clear OK!", 1000);
			handler="menu";
			oInset[insetActive].reload();
		},null,_img("_ST_delete.png")));
		if(!is_start()&&Main.GL['lang']!="ru") Menu.push(Array(menuSelect++, "_FPTranslate_ "+Main.GL["lang"], "cmdTranslate"));
		
		if(gP("XML_URL").indexOf("about:settings")!=0){
			if(!is_start()) Menu.push(Array(menuSelect++, "_FPNaitiVglobPoiske_...", "cmdSearch"));
			
			if(!is_start()) Menu.push(Array(menuSelect++, "Рецензии и фильмография...", function(){
				var data={"title":"Поиск фильмографии и рецензий на кинопоиске: "};
				data["chan"+"nels"]=[];				
				
				if(oInset[insetActive].history.length>1){
					var ttl=oInset[insetActive].history[oInset[insetActive].history.length-1]["title"].split(" ");
					var s="";
					for(var i=0;i<ttl.length;i++) {
						s+=ttl[i];
						if(i<ttl.length-1) s+=" ";
						data["chan"+"nels"].unshift({"logo_30x30":"http://st.kp.yandex.net/images/logoWhite.png","title":s,"playlist_url":"http://p.lnka.ru/http://kinopoisk.ru/?id=search&search="+encodeURIComponent(s)});
					}
				}
				
				ttl=ch["title"].replace(/\s+/g," ").split(" ");
				if(ttl.indexOf("<div")==0){
					ttl=ch["title"].match(/nowrap;'>(.*?)</)[1].replace(/("|'|т\/c|х\/ф|,|Т\/с)/ig," ").replace(/\s+/g," ").split(" ");
					console.log("ttl="+ttl);
				}
				var s="";
				for(var i=0;i<ttl.length;i++) {
					s+=ttl[i];
					if(i<ttl.length-1) s+=" ";
					data["chan"+"nels"].unshift({"logo_30x30":"http://st.kp.yandex.net/images/logoWhite.png","title":s,"playlist_url":"http://p.lnka.ru/http://kinopoisk.ru/?id=search&search="+encodeURIComponent(s)});
				}
				handler="menu";
				OpenUrl(data,"usb://"+gP("XML_URL")+"#kinopoisk");
				
			}));
			Menu.push(Array(menuSelect++, "_FPNastroiki_", "cmdMenuSettings"));
		}
		//console.log("m url="+gP("XML_URL")+" logo="+ch["logo_30x30"]);

		if(gP("XML_URL").indexOf("usb:/")==0||(platform=="sams"&&curCh("stream_url")!="")) {
			Menu.push(Array(menuSelect++, "_FPKopirovat_",  function(){
				var ss="",ssn="";
				markedObj.entries(function(ch,n){
					s=(gV(ch,"playlist_url")+gV(ch,"stream_url")).replace("usb://","").replace("xml://","");
					if(s.indexOf("md5hash")!=-1){
						Main.inf("_FPNeedToOpenAndCloseTheVideoPlayerThenRepeatCopying_!",1500);
						handler="menu";
						return;
					}
					if(ss!="") ss+="-|-";
					ss+=s;
					if(ssn!="") ssn+="-|-";
					ssn+=ch["title"];
				});
				markedObj.cancel();
				copyUsb=ss;
				copyUsbNames=ssn;				
				}));
			if(gP("XML_URL")!="usb://"&&gP("XML_URL").indexOf("usb:/")==0){
				if(copyUsb!="") Menu.push(Array(menuSelect++, "_FPVstavit_", function(){
					s=gP("XML_URL").replace("usb://","").replace("xml://","");
					copyUsbMode=0;
					numret=0;
					if(s.length>0) {
						Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> _FPWhileCopyingFilesCannotViewVideoAndAudio_");
						pasteFile(copyUsb,s,copyUsbNames);
					}
					copyUsb="";
					setTimeout("oInset[insetActive].reload();",850);
				}));
				
				Menu.push(Array(menuSelect++, "<font color=red>_FPUdalit_</font>", function(){
					confirmed.create("_FPAre you sure_?","_FPUdalit_").fun0=function(){
						markedObj.entries(function(ch,n){
							s=(gV(ch,"playlist_url")+gV(ch,"stream_url")).replace("usb://","").replace("xml://","");
							if(s.length>0) usbDelete(s);
						});
						oInset[insetActive].reload();
					};
					markedObj.cancel();
				},null,_img("_ST_delete.png"))); 
			}
		}
		Menu.push(Array(menuSelect++, "_FPZakladki_", "cmdGoURL","about:favorites",_img("_ST_zakl.png")));
		//Menu.push(Array(menuSelect++, "_FPVneshnie_ _FPzakladki_", "cmdExtopen"));
		if(Main.GL["remote"]>0){
			Menu.push(Array(menuSelect++, "Обновить сост. RemoteFork", "cmdRemoteUpdate"));
		}	
		tts="_FPVijtiV_ Fork Store";
		if(is_tizen)  tts+=" (HTML5)";
		if(uaJ!="mag"&&uaJ!="dune"&&!is_tizen&&platform!="android-device") Menu.push(Array(menuSelect++, tts, "cmdForkStore"));
		Menu.push(Array(menuSelect++, "_FPEXIT_", "cmdExit"));
		}
	}

	if(Menu.length==0){
		Main.inf("Empty menu!",1200);
		return;
	}
	Menu.push(Array(menuSelect++, "_FPCancel_", "cmdCancel"));	
	var menuCh="";
	for (var index = 0; index < menuSelect; index++)
	{
	var m_img="";
	if(gV(Menu[index],4)!="") m_img=Menu[index][4];
	else if(typeof Menu[index][2]=="string"){
		if(Menu[index][2]=="cmdMenuSettings") m_img="/insetM"+"enu.png";
		else if(Menu[index][2]=="cmdSettings") m_img="/settings.png";
		else if(Menu[index][2]=="cmdExit") m_img="/exit.png";
		else if(Menu[index][2]=="cmdUp") m_img="/move.png";
		else if(Menu[index][2]=="cmdRemoteUpdate") m_img=$_("remotesrc").src;
		else if(Menu[index][2]=="extmedia") m_img="/extmedia.png";
		else if(Menu[index][2]=="exthtml5") m_img="/exthtml5.png";
		else if(Menu[index][2]=="cmdGroup") m_img="/group.png";
		else if(Menu[index][2]=="cmdExtopen") m_img="/extbookm.png";
		else if(Menu[index][2]=="cmdSetStart") m_img="/cmdSetStart.png";
		else if(Menu[index][2]=="cmdSorting") m_img="/sort.png";
		else if(Menu[index][2]=="cmdForkStore") m_img="/exittostore.png";
		else if(Menu[index][2]=="cmdSearch") m_img="/search.png";
		else if(Menu[index][2]=="cmdSearchKinopoisk") m_img=""+"/recenzii.png";
		else if(Menu[index][2]=="cmdMail") m_img="/mail.png";
		else if(Menu[index][2]=="cmdEdit") m_img="/edit.png";
		else if(Menu[index][2]=="cmdDonate") m_img="/donate-button.png";
		else if(Menu[index][2]=="cmdOpenStart") m_img="/b/d.png";
		else if(Menu[index][2]=="Bookmarks") m_img="/addzakl.png";
		else if(Menu[index][2]=="cmdReload") m_img="/reload.png";
		else if(Menu[index][2]=="cmdTranslate") m_img="/translate.png";
		else if(Menu[index][2].indexOf("cmdDel")==0) m_img="/delete.png";
		else if(Menu[index][2]=="cmdHistory") m_img="/history.png";
		else if(Menu[index][2]=="cmdToStart") m_img="/addtostart.png";
		else if(Menu[index][2]=="cmdSelect"||Menu[index][2]=="cmdSelectAll") m_img="/sele"+"ct_all.png";
		else if(Menu[index][3]=="vadd") m_img="/addzakl.png";
		else if(Menu[index][3]=="vdel") m_img="/delete.png";
		else if(Menu[index][2]=="cmdDelFromStart") m_img="/delete.png";
		else if(Menu[index][3]=="lock") m_img="/lock.png";
		else if(Menu[index][3]=="unlock") m_img="/unlock.png";
		else if(Menu[index][3]=="bookmarks/toolbar") m_img="/addzakl.png";
		else if(Menu[index][2]==""&&typeof lastBookm["logo_30x30"]!=undefined) m_img=lastBookm["logo_30x30"];
		else if(Menu[index][2]=="cmdSetIcon"&&Menu[index][3]!="cancel") m_img=Menu[index][3];
	}
	if(gV(Menu[index],5)=="right"||Menu[index][2]=="Bookmarks"||Menu[index][2]=="cmdMoveBookmarks"||Menu[index][2]=="cmdAudio"||Menu[index][2]=="cmdEdit"||Menu[index][2]=="cmdSorting") 
		var f_img="<img align='right' style='padding-top: "+css_wh(5)+"px; margin-right: "+css_w(-7)+"px;' src='"+_img("_ST_b_f.png")+"' width='"+css_w(21)+"' height='"+css_wh(16)+"' />";
	else f_img="";

		
	if(m_img.indexOf("/")==0) m_img="/img"+m_img;
	if(m_img!="") m_img="<img src='"+_img(m_img)+"' width='"+css_w(21)+"' height='"+css_wh(16)+"' />";
	else m_img="&nbsp;";
	
	if(Menu[index][2]=="cmdForkStore") menuCh+="<div style='height:1px;margin:2px 0px 0px 0px;border-top:1px solid gray;'>&nbsp;</div>";
	menuCh=menuCh+"<div"+FgetSetting(1,[" onmousemove=\"menuSelect="+index+";Main.ShowMenuPos(menuSelect);\" onclick=\"subMenuEnter();\"",""])+" id='menuCh"+index+"' style='padding:3px 3px 3px 2px;margin:0px;white-space: nowrap;line-height:100%;max-width:600px;overflow:hidden;padding:0px 6px 0px 4px;'><div style='float:left;height: 100%;width:"+css_w(28)+"px;padding-top:0px;'>"+m_img+"</div>"+Menu[index][1]+f_img+"</div>";
	}
	
	$_("MenuCh").style.width="auto";
	$_("MenuCh").style.display="block";
	$_inner("MenuCh",menuCh);
	
	ch_l=290;
	ch_h=70;		
	if(m=="topmenu") ch_l=$_("kb6").offsetLeft-$_("MenuCh").offsetWidth-1;
	else if(m=="favmenu") ch_l=$_("kb5").offsetLeft-$_("MenuCh").offsetWidth-1;
	else if(getSelect()==-1) {
		ch_h=25;	
		ch_l=$_(allI()[insetSelect]).offsetLeft;
	}	
	else if(getSelect()<0) {
		ch_h=73;
		ch_l=100+sdbarSel*100;
	}
	else{
		ch_h = $_("site").offsetTop+$_("ch"+getSelect()).offsetTop+20;//
		if(ch_h+$("#MenuCh").height()>$("#site").height()){
			ch_h=$("#site").height()-$("#MenuCh").height()-20;
		}
		
		ch_l=$_("ch"+getSelect()).offsetLeft+($_("ch"+getSelect()).offsetWidth/2);
		if((ch_l+40+$("#MenuCh").width())>$("#site").width()) ch_l=$("#site").width()-$("#MenuCh").width()-40;
	}
	
	if(ch_l<0) ch_l=0;
	console.log("Menu h="+ch_h+" l="+ch_l+" mw="+$_("MenuCh").offsetWidth);
	if(ch_h<10) ch_h=10;
 	$_("MenuCh").style.top=ch_h+"px";
	$_("MenuCh").style.left=Math.ceil(ch_l)+"px";
	$_("MenuCh").style.borderRadius="0px";
	$_("MenuCh").style.overflowY="auto";
 	$_("MenuCh").style.maxHeight="90%";
	handler="context";
	Main.ShowMenuPos(0);
};
Main.ShowMenuPos = function(n,mode){
	if(subMenu.length){
		if(mode){
			submenuSelect=n;	
			if(submenuSelect<0) submenuSelect=subMenu.length-1;
			if(submenuSelect>(subMenu.length-1)) submenuSelect=0;
			for (var index = 0; index < subMenu.length; index++)
			{
				if(index==submenuSelect) 
					$_("submenuCh"+index).style.backgroundColor="#4281F4";			
				else 
					$_("submenuCh"+index).style.backgroundColor="transparent";
				
			}
			return;
		}
		else{
			if(submenuParent!=menuSelect) closeSubMenu();
			else return;
		}
		
	}
	menuSelect=n;
	if(menuSelect<0) menuSelect=Menu.length-1;
	if(menuSelect>(Menu.length-1)) menuSelect=0;

	for (var index = 0; index < Menu.length; index++)
	{   
		if(index==menuSelect) {
			$_("menuCh"+index).style.backgroundColor="#4281F4";
		}
		else {
			$_("menuCh"+index).style.backgroundColor="transparent";
		}
	}
	var tmp=$_("site").offsetTop;
	tocroll($_("MenuCh"),$_("menuCh"+menuSelect));
	//$_("MenuCh").scrollTop=$_("menuCh"+menuSelect).offsetTop-100;
	$_("site").offsetTop=tmp;

};
function tocroll(p,c){
	var ch_pos=c.offsetTop-p.scrollTop;
	var site_bot=p.offsetHeight;
	var y_t=Math.ceil(c.offsetTop-site_bot*0.18);		
	var y_b=Math.ceil(c.offsetTop+c.offsetHeight-site_bot*0.87);
	if(y_t<p.scrollTop) {
		p.scrollTop=y_t;
	}
	else if(y_b>p.scrollTop) p.scrollTop=y_b;
}
function cookieCompress(m,v,n){
	if(v=="") return "";
	if(n.indexOf("url")==0){
		if(m=="setsW"){
			var t=JsonParse(v);			
			var s="";
			if(t.length>1) var x=t.length-2;
			else x=0;
			for(var i=x;i<t.length;i++) {
				s+=t[i]["url"]+"~"+t[i]["img"]+"~"+t[i]["title"]+"|||";
			}			
			return s;
		}
		else if(m=="readW"){
			var t=v.split("|||");
			var a=[{"url":'about:blank',"img":"","title":""}];
			for(var i=0;i<t.length;i++) {				
				var x=t[i].split("~");
				if(x[0]==undefined||x[0]=="") continue;
				a.push({"url":x[0],"img":x[1],"title":x[2]});
			}
			return JsonSerialize(a);
		}
	}
	else if(n=="settings"){
		v=v.replace(/\r/g,"").replace(/\n/g,"");
		var jsonSets=["otherSettings","JTVRegion","next","quality","passwordkey","password","recovery","player","fon","pr","color","remote","remoteip","streamplayer","lang","buffer","Ph","Pw","vk_code","vk_id","vk_token","fs","sortiptv","xmode","pip","audioplayer","ts","timeoutiptv","rate","country","snow","livesearch","weather","serv","sidebar","return","adult","time","udp","keyboard","proxy","third","scrsaver","name","zoom","acestream","font","torrserve","headers"];
		if(m=="setsW"){
			var t=JsonParse(v);
			var s="";
			for(var i=0;i<jsonSets.length;i++) {
				if(typeof t[jsonSets[i]]=='undefined') t[jsonSets[i]]="";
				s+=t[jsonSets[i]]+"|";
			}		
			return s;
		}
		else if(m=="readW"){
			var t=v.split("|");
			var a={"zakladki.xml":'_FPzakladki_ / _FPRaznoe_',
					"zakladkiSerials.xml":"_FPzakladki_ / _FPSeriali_",
					"zakladkiFilms.xml":"_FPzakladki_ / _FPFilmi_",
					"zakladkiIPTV.xml":"_FPzakladki_ / IPTV"};
			for(var i=0;i<jsonSets.length;i++) {				
			//	console.log(jsonSets[i]+"="+t[i]);
				a[jsonSets[i]]=t[i];
			}
			return JsonSerialize(a);
		}
	}
}
sd_timer={};
var wchanged=0;
Main.writeFile = function(n,v,sd){
	try{
		wchanged=1;
		v=v.toString();
		v=""+v;
		v=v.replace(/\r/g,"").replace(/\n/g,"").replace(/\t/g,"");
		if(n=="settings") v=cookieCompress("setsW",v,n);
		FileObj[n]=v;
		//if(TS>0&&autoimpok==2)	return;
		
		if(platform=="sams"){
			v=""+v;
			var fileSystemObj = new FileSystem(); 
			var fileObj = fileSystemObj.openCommonFile(curWidget.id + '/'+n,'w'); 
			if(fileObj!=null){
				fileObj.writeAll(v); 
				fileSystemObj.closeCommonFile(fileObj); 
			}
		}
		else{
			if(ifrrw){
				$_("ifrrw").contentWindow.postMessage({'cmd': 'write'+n,'text': v}, "*");
				return;
			}
			if(!supportStorage) {
				if(n=="rek"||n=="rt") Main.writeFileC(n,v);
				else if(n=="settings") Main.writeFileC(n,v);
				else if(n=="searches"||n=="enteres"||n=="glsearch"||n=="glstart") Main.writeFileC(n,v);
				else if(n.indexOf("xxurl")==0) Main.writeFileC(n,v); 
				FileObj[n]=v;
			}
			else{
				if (window.localStorage !== null) {
					window["localStorage"].setItem(n,v);
				}
				else {
					console.log("_FPOshibka_ чтения данных!");
					Main.inf("_FPOshibkaSohrDannih_!");
				}	
			}
		}
	}
	catch(e){console.log(e);return "";}
};
var defdel="";
Main.readFile = function(n){
	if(n=="") return "";
	var s="";
	try{
		if(TS&&autoimpok>=2){
			if(typeof FileObj[n] !="undefined") s=FileObj[n];	
			else s="";
		}
		else{
			if(sd_timer[n]!=null) return FileObj[n];
			if(platform=="sams"){
				var fileSystemObj = new FileSystem(); 
				var fileObj = fileSystemObj.openCommonFile(curWidget.id + '/'+n,'r');
				if(fileObj!=null) {s=fileObj.readAll();fileSystemObj.closeCommonFile(fileObj); }
				else s="";
				
			}
			else{
				if(ifrrw){
					if(typeof FileObj[n] !="undefined") s= FileObj[n];
					else s= "";
				}				
				else if(!supportStorage) {
					if(n=="rek"||n=="rt") s= Main.readFileC(n);
					else if(n=="settings") s= cookieCompress("readW",Main.readFileC(n),n);
					else if(n=="searches"||n=="enteres"||n=="xurlInset"||n=="glsearch"||n=="glstart") s= Main.readFileC(n);
					else if(n.indexOf("xurl")==0) s= cookieCompress("readW",Main.readFileC(n),n);
					else if(typeof FileObj[n]!='undefined') s= FileObj[n];
				}
				else if (window.localStorage !== null) {
					if(typeof window['localStorage'].getItem(n) !="string" || typeof localStorage.getItem(n)=="undefined") s= "";
					else s= window["localStorage"].getItem(n);
				}
				else {
					console.log("_FPOshibka_ чтения данных!");
					Main.inf("_FPOshibkaChDannih_!");
				}
			}
		}
	}		
	catch(e){
		console.log(e);
		s="";
	}
	if(n=="settings"&&s.indexOf("{")==-1&&(s.indexOf("|")!=-1||s.indexOf("7C")!=-1)) s= cookieCompress("readW",s,n);
	 
	
	if(!isValidJSON(s,n)){
		s="";
		console.log("damage "+n);
		Main.inf(n+" damage, cleared!");
	}
	if(s==""&&n=="glstart") s=defdel;
	s=s.replace(/_OS_/g,"http://obovse.ru/smarttv/");
	s=s.replace(/_OL_/g,"http://obovse.ru/alexkdpulg.php?list=");
	s=s.replace(/\r/g,"").replace(/\n/g,"").replace(/\t/g,"");
	if(n.indexOf("zakladki")==0&&s!=""&&s.indexOf("null")>0){
		var data=JsonParse(s);
		for (var index = 0; index < data["channels"].length; index++)
		{
			if(data["channels"][index]==null) {
				data["channels"].splice(index,1);
				index--;
				continue;
			}
		}
		s=JsonSerialize(data);
	}
return s;
};


function isValidJSON(src,n) {
	try{
		if(src.indexOf('<div id="')>0) return false;
		if(src.indexOf("{")==0||src.indexOf("[")==0){
			var i=-1;
			while(src[++i]){}
			if(src[i-1]=="]"||src[i-1]=="}"||src[i-2]=="]"||src[i-2]=="}"||src[i-3]=="]"||src[i-3]=="}") return true;
			else return false;
		}
	}
	catch(e){return false;}
	return true;
};

Main.readFileC = function(name) {
	try{
	if(platform=="android-device") return "";
	if(typeof FileObjC[name]!="undefined") return FileObjC[name];
	var matches = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1') + "=([^;]*)"));
	return matches ? decodeURIComponent(matches[1]) : ""; 
	}
	catch(e){return "";}
};
FileObjC={};
Main.writeFileC = function(name, value) {
	try{
	if(platform=="android-device") return "";
	FileObjC[name]=value;
	
	if(ifrrw){
		$_("ifrrw").contentWindow.postMessage({'cmd': 'writeFileC'+name,'text': value}, "*");
		return;
	}
	
	props = {path:"/",expires:99999999};
	var exp = props.expires;
	if (typeof exp == "number" && exp) {
		var d = new Date();
		d.setTime(d.getTime() + exp*1000);
		exp = props.expires = d;
	}
	if(exp && exp.toUTCString) { props.expires = exp.toUTCString(); }

	value = encodeURIComponent(value);
	var updatedCookie = name + "=" + value;
	for(var propName in props){
		updatedCookie += "; " + propName;
		var propValue = props[propName];
		if(propValue !== true){ updatedCookie += "=" + propValue; };
	}
	document.cookie = updatedCookie;
	console.log("uc1="+updatedCookie);
	console.log("uc2="+document.cookie);
	if(document.cookie.indexOf(name + "=" + value)==-1&&!supportStorage) setTimeout(function(){Main.inf("Ошибка записи данных в Cookies! Сбросьте настройки виджета",1500);},300);
}
catch(e){return false;}

};

Main.ShowQualPos = function(){
	if(Main.qualSelected<0) Main.qualSelected=Main.QualityURL.length-1;
	if(Main.qualSelected>Main.QualityURL.length-1) Main.qualSelected=0;
	try{
	for (var index = 0; index < Main.QualityURL.length; index++)
	{
		if(index==Main.qualSelected) {
		$_("qmenuCh"+index).style.border="1px solid white";
		}
		else {
		$_("qmenuCh"+index).style.border="1px solid transparent";
		}
	}	
	}
	catch(e){console.log(e);}
};
function getbut(id,img,url,text){	
	html="<div class='btextss' id='dbt"+id+"' style='float:left;'"+(text==""?"display:none;":"")+FgetSetting(1,[" onclick=\""+url+"\"",""])+"><img id='but"+id+"' style='margin-top:2px; padding-left:"+css_w(12)+"px;width:16px; height:16px;' src='"+_img(img)+"' />";
	html+="<span id='bt"+id+"' style=''>"+text+"</span>";
	html+="</div>";
	return html;
}

function tmf(){
	clearTimeout(np_timer);
	if(platform=="tizen") keyHandler({"keycode":10009,"preventDefault":function(){}});
	else keyHandler({"keycode":VK_BACK,"preventDefault":function(){}});
}

var goBack=false,norek=false;

function gotoStart(){
	try{
		oInset[insetActive].navigate("about:blank");
		//Main.getLocal("about:blank");	
		Main.Password="";
	}
	catch(e){
		Main.popUp("Err open START menu:<br>"+e.message,5000);
		console.log(e);
	}	
	//Main.PlayChannel(null,{"title":"_FPDobroPozhalovat_","logo_30x30":"none","playlist_url":Main.starturl,"stream_url":""});

}
function writePrev(url,mode){
	try{
		url=oInset[insetActive].get("url");
		if(url.indexOf("no_save")>0||url=="submenu") return 0;
		if(mode||version_local_js){
			var n_start=9,n_per=9,n_zakl=9, j=0;
			for(var i=oInset[insetActive].history.length-1;i>-1;i--){
				if(is_start(oInset[insetActive].history[i]["url"])&&n_start==9) n_start=j;
				if(oInset[insetActive].history[i]["title"]=="_FPPerPoAdr_"&&n_per==9) n_per=j;
				if((oInset[insetActive].history[i]["url"].indexOf("bookmarks")==0||oInset[insetActive].history[i]["url"].indexOf("zakladki")==0)&&n_zakl==9) n_zakl=j;
				
				
				j++;
			}
			console.log(n_start+"/"+n_per+"/"+n_zakl);
			if(n_start<5||n_per<3||n_zakl<3||mode){
				if(n_start==0||n_per==0||n_zakl==0) return 0;
				console.log("save prev");
				var savePrev = JsonParse(Main.readFile("prev_cache"));
				if(savePrev==null) savePrev={};
				console.log(url);
				
				if(typeof prev[url]["setcache"] !="undefined") if(prev[url]["setcache"]!=""){
					Main.popUp("<img width='35' height='35' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> Эта страница была загружена с кеша и может содержать устаревшие данные! Проверьте наличие интернет соединения или возможно страница была перемещена по новому адресу!", 2200);
					console.log("not write to cache");
					return 0;
				}
				savePrev[url]={"setimg":oInset[insetActive].get("img"),"settitle":oInset[insetActive].get("title"),"typeList":prev[url]["typeList"],"setcache":Math.ceil(T.inetTime/1000),"channels":prev[url]['channels'],"url":url};
				Main.writeFile("prev_cache",JsonSerialize(savePrev));
			}
		}
		return 1;
	}
	catch(e){
		console.log(e);
	}
}
function nohtml(){
	console.log("no html player");
	Main.PlayChannel("media");
}
var rCook=new RegExp("^https?://(www\.|m\.|p\.lnka\.ru/|fxmlparsers\.ru/)?(https?://)?(.*?)(:|\\?|/|$|#)");

function addident(u,m){
	if(m==null) m=u;
	var ident="box_client=lg&box_mac="+Main.mac+"&initial="+box_client+"|"+Main.mac+"|"+encodeURIComponent(gV(Main,"hardware"))+"|"+Main.serial+"|"+gnxu+"|"+encodeURIComponent(gV(Main.GL,"name"))+"&vr="+vr+"&platform="+uaJ+"&country="+ipCountry+"&tvp="+timestamp+"&hw="+countHw;
	if(app_cors||(Main.GL["remote"]>=2&&Main.GL["remoteactive"])){
		var type="";
		if(app_cors) {
			if(Main.series=="D"||Main.series=="C") type="sams_d";
			else type=uaJ;
		}
		else if(Main.GL["remoteip"].indexOf(":8027")>0) type="curl_windows";
		else if(Main.GL["remoteip"].indexOf(":8028")>0) type="curl_androind";
		ident+="&cors="+type;
	}
	if(user!=null) ident+="&box_user="+encodeURIComponent(gV(user,"email"));
	if(typeof Main.macv!="undefined") ident+="&mv="+Main.macv;
	if(oID!="") ident+="&oID="+oID;
	if(u==null) {
		ident=ident.replace(/ /g,"%20");
		return "&"+ident;
	}
	//console.log(zstorage);
	var post=gV(u.match(/(#POST.*$)/),1);
	u=u.split("#")[0];
	if(!u.match(/(alexkdpulg\.php|\/obovse\.ru\/)/)&&u.match(/^https?:\/\//)){
		console.log("read zstorage "+u);
		var dm=u.match(rCook);
		console.log(dm);
		if(dm!=null) {dm=dm[3];}
		else dm="localhost";		
		console.log(zstorage[dm]);
		if(dm=="cloudflare.appfxml.com"&&!zstorage[dm]&&zstorage["cloudflare.appinfo.su"]) zstorage[dm]=zstorage["cloudflare.appinfo.su"];
		if(Main.GL["vk_id"]!=""&&dm=="vk.com"&&typeof zstorage[dm]=="undefined") {
			if(typeof zstorage[dm]=="undefined") zstorage[dm]={};
			zstorage[dm]["vk_id"]=Main.GL["vk_id"];
			zstorage[dm]["vk_token"]=Main.GL["vk_token"];			
		}
		if(typeof zstorage[dm]!="undefined") {
			for(var i in  zstorage[dm]) ident+="&cookie["+i+"]="+encodeURIComponent(zstorage[dm][i]);
		}		
		
	}
	if(u.indexOf("initial=")>0&&u.indexOf("box_mac")>0) return u+post;
	if(u.indexOf("?")>0) u+="&";
	else u+="?";
	ident=ident.replace(/ /g,"%20");
	u+=ident;
	if(m==1) u=u.replace(/\|/g,"-.-");
	return u+post;
}


var pl_serv=0,pl_count=1;
var flashmode=null,lastmode=null,is_rek=false,rek_mode;
var handmode=null;
function getmode(url){
	if(url==null) url="";
	var m;
	if(handmode!=null) m=handmode;
	else{
		
	}
	if(platform=="sams"&&m!="jw") m="media";	
	return m;	
}

function is_xxx(n,n2){
	if(typeof n=="object"){
		if(gV(n,"title")==""&&typeof n[0] =="undefined") return 0;
		for(var i in n){
			if(is_xxx(n[i])) return 1;
		}
		return 0;
	}
	if(n2!=null) if(n2!="") n=n2;
	if(n==null) n="";
	if(typeof n != 'string') return 0;
	n=n.split("#POST")[0];
	if(n.match(/^(cmd:)/)) return 0;
	if(n.match(/(http:|\/\/)/)){
		if(n.match(/(18_plus|18plus|porn| ххх | ххх$|^xxx | sex |sex |adult)/i)) return 0;
		else return 0;
	}
	if(n.match(/(русская ночь|18plus|playboy|creampi|compilati|18_plus|18\+|porn|hustler| ххх | ххх$|^xxx | sex |sex |adult| anal|pron|masturb|порно|секс| анал|мастурб|минет|эротика|brazzers)/i)) return 0;
	return 0;
}
function is_parse_self(u1,u2){
	var dm=u1.match(/^https?:\/\/(.*?)(:|\?|\/|$)/);
	if(dm!=null){
		dm2=u2.match(/^https?:\/\/(.*?)(:|\?|\/|$)/);
		if(dm2!=null) if(dm[1]==dm2[1]) return 1;
	}
	return 0;
}
function is_local(url){
//	if(url.match(/^(\/|usb:\/\/)/)) return true;	
//	if(url.match(/^http:\/\/(127\.|^10\.|^172\.1[6-9]\.|^172\.2[0-9]\.|^172\.3[0-1]\.)/)) return true;
//	if(url.match(/(\/treeview|:45397\/|:8027\/|:8028\/|\/parserlink|\/smarttv\/acestream\.php)/)) return true;
//	var ip="";
//	if(Main.GL["acestream"]!="") ip=Main.GL["acestream"].split(":")[0];
//	if(Main.GL["remoteip"]!="") ip=Main.GL["remoteip"].split(":")[0];
//	if(ip!="") if(url.indexOf("http://"+ip)==0) return true;
	
	return false;
}
function is_directly(url,wp){
	if(is_local(url)||wp==-2||url.match(/(alexkdpulg\.php|mylist\.obovse\.ru|obovse.ru\/smarttv)/)) return true;
	return false;
}


function fromSpider(){
	var res=false;
	if(gP("XML_URL").indexOf("http")!=0||gP("XML_URL").indexOf("http://cloudflare.appfxml.com/browseraccount")==0||gP("XML_URL").indexOf("alexkdpulg.php?bylist=")>0) return false;
	for(i=oInset[insetActive].history.length-1;i>=0;i--){
		try{
			var url=oInset[insetActive].history[i]["url"];
			var t=oInset[insetActive].history[i]["title"];
			console.log("fromSpider "+i+"="+url);
			if(url=="mylist"||url=="favorites"||t.indexOf("_FPPerPoAdr_")==0) return false;
			if(url.indexOf("http://spiderxml.com/top")==0){
				console.log("from spider");
				return true;
			}
			if(is_start(url)){
				console.log("stop");
				break;
			}
		}
		catch(e){}
		
	}
	return res;
}

function is_white(n){
	n=n||gL("XML_URL")||gP("XML_URL");
	if(!n) return 0;
	if(is_xxx(curCh())) return 0;
	if(n=="about:settings"||n.indexOf("vk_audio")>0) return 1;
	//if(curCh("advert"))  return 1;	
	var isx=0,iso=0;
	for(i=oInset[insetActive].history.length-1;i>=0;i--){
		try{
			var url=oInset[insetActive].history[i]["url"];
			var t=oInset[insetActive].history[i]["title"];
			console.log("iwu"+i+"="+url);
			if(is_start(url)||url.indexOf("http")!=0){
				break;
			}
			if(is_xxx(url)||is_xxx(t)){
				console.log("isx=1");
				isx=1;
			}
		}
		catch(e){}
		
	}
	if(!isx) return 1;
	return 0;
}

function is_m3u8(url){
	if(url==null) url=playUrl;
	if(url=="") return 0;
	if(typeof url == 'undefined') return 0;
	if(curCh("type")=="vod") return 0;
	if(curCh("type")=="hls") return 2;
	
	if(url.match(/\.(flv|mp4|mkv|avi|3gp|m2t|m2ts|mov|mpg|mpeg|ts).{0,1}$/)) {
		console.log(" nom3u8 - file extension .mp4");
		return 0;
	}	
	if(url.match(/\.m3u8/)) {
		console.log("m3u8 - file extension");
		return 2;
	}
	if(gP().global["is_iptv"]===true||gP().global["is_iptv"]=="true"||gP().global["is_iptv"]>0) return 1;
	if(url.indexOf("proxym3u8")>0) return 2;
	if(url.indexOf("ace/getstream")>0) return 0;
	if(url.indexOf(":8027")>0) return 0;
	if((url.indexOf("j.mp")>0&&gP().is_iptv>2)) return 2;
	
	else if(url.indexOf("/chtst")>0||url.indexOf("/udp")>0||url.indexOf("/hls")>0) return 1;
	else if(gP("XML_URL").indexOf(".m3u")>0&&url.indexOf("iptv")>0) return 1;
	else return 0;
}

function oRequestUrl(url){
	console.log("oRequestUrl="+url);
	oInset[insetActive].navigate(url);
}								

var countHw=1.4;
function updateLogin(m){
	try{
		console.log("update login");
		if(m==null) setTimeout("if(countHw==-1) updateLogin();",50000);
		if(Main.mac==undefined) return;
		var url=addident("http://cloudflare.appfxml.com/browseraccount/?do=ping");
		if(platform=="android-device") url+="&signature="+Main.signature+"&build="+Main.build;
		url+="&mtype="+model+"-"+Main.virtual+"&uadns="+uadns+"&other="+lg_model+"-"+lg_v+"&loader_platform="+loader_platform+"&hm="+Main.readFile("hm");
		
		uHelper.create().hid().addh({"Referer":"http://forkplayer.tv/device_"+Main.hardware+"_"+uaJ+"_"+Main.mac}).get(url).parse=function(s){
			if(gV(s)!=""){
				updateLoginData(s);		
				Main.writeFile("lastdata", s);
			}
		}
	}
	catch(e){
		console.log(e);
		Main.popUp("err updateLogin<br>"+e.message, 1800);
			countHw=1.8;	
		}
	
}
var user=null;
function updateLoginData(s){
	try{
		console.log("updateLoginData");
		console.log(s);
		if(typeof s=='undefined') s="";
		if(s=="") s="3|MTNONEc2ODc5NAR|||||||||||||||";
		var t=s.split("|");	
		countHw=t[0];
		if(countHw=="") countHw=1.6;
		else if(isNaN(parseFloat(countHw))) countHw=1.6;
		if(gV(t,2)!="") ipG=t[2];
		ipCountry=t[3];
		ipC=t[4];
		dateto=t[5];
		waitdonate=t[6];
		timestamp=t[7];
		if(t[8].indexOf("/device")>0) xhr_referer=3;	
		else if(t[8].length>0) xhr_referer=1;
		else xhr_referer=0;
		if(gV(t,9)!=""){
			user={"login":t[9],"email":t[10],"md5":t[11]};
			uHelper.updateDef();
		}
		else {
			user=null;
		}
		if(typeof t[12]!="undefined") {
			if(t[12]=="info"){
				confirmed.create(t[13],"Profile");
			}
		}
		
		if(timestamp<1) rek_url="rek_on";
		else rek_url="";
		gnxu=t[1]+"|"+md5("fork"+Main.mac+Main.mac+Main.serial+Main.virtual+model+ipG+"player").substr(2,15).toUpperCase()+"|"+model+"|"+Main.virtual;
		if(user!=null){
			if(gV(timestamp)<3)
			t='<div id="butacc" style="position:absolute;border-left: 7px solid transparent; border-right: 7px solid transparent;border-bottom: 12px solid #ffc107;	margin: -14px 0px 0px -13px; overflow: hidden;text-align: center;"></div><span style="position: absolute; font-size: 11px; margin-top: -11px;margin-left: -8px;">i</span>';	
			else
			t='<div id="butacc" style="position:absolute;position: absolute; width: 13px; height:13px; margin: -14px 0px 0px -13px;      background-color: #009688;font-size: 11px;overflow: hidden;text-align: center;border-radius: 5px;">'+user["email"].substr(0,1)+'</div>';				
		}
		else {
			t='<div id="butacc" style="position:absolute;position: absolute; width: 13px; height: 13px; margin: -14px 0px 0px -13px; background-color: #b5bdc3; font-size: 11px;overflow: hidden;text-align: center;border-radius: 5px;">x</div>';
		}
		$_inner('bt6',t);
	}
	catch(e){
		countHw=1.65;
		Main.popUp("Update login failed<br>"+e.message, 2000);
		console.log(e);
	}
}
var lastBookm={"url":""},rt_obj=null;
function xhr_bookmark(u,cmd,str,count,request_id){
	console.log("OPEN bookm="+u+" cmd="+cmd);
	var data={"channels":[]};
	s=Main.readFile("bookmarks");
	var sd=[];	
	if(s!=""){
		sd=JsonParse(s);
		if(sd==null) sd=[];
		if(typeof sd.push=="undefined") sd=[];
	}
	if(u.match(/^(zakladki)/)){
		if(gV(cmd)=="update") Main.writeFile(u,JsonSerialize(str));
		s=Main.readFile(u);
	    var d=JsonParse(s);
	    if(d!=null) if(typeof d.channels!="undefined") data.channels=d.channels;
	}
	else if(u=="bookmarksadd"){
		var n=sd.length+1;
		data.channels.push({"logo_30x30":_img("_ST_1px.png"),"title":"<"+"Избранное "+n+">","value":"Избранное "+n,"search_on":"_FPName_:","playlist_url":"payd_name"});
		data.channels.push({"logo_30x30":_img("_ST_ok.png"),"value":"","title":"_FPPodtverdit_","playlist_url":"bookmarksaddok","description":""});
	
	}
	else if(u=="bookmarksaddok"){
		if(gP().input&&gP().input["name"]){
			sd.push({"title":gP().input["name"],"type":"dir","playlist_url":"bookmarks/"+(sd.length+1)});
			Main.writeFile("bookmarks",JsonSerialize(sd));
			return {"cmd":"historyback(1);reload();","channels":[{"title":"Add OK"}]};
		}
		else Main.inf("Empty name ",1500);
	}
	else{
		if(u.indexOf("bookmarks/extbookm")==0) {
			console.log("bookmarks/extbookm");
			oRequestUrl("/browseraccount/?do=extbookm&v=get&dir="+u);
			return;
		}	
		if(u.indexOf("bookmarks/addext")==0) {
			var url="bookm="+encodeURIComponent(JsonSerialize(str));		
			lastBookm["url"]=u;
			lastBookm["title"]="_FPVneshnie_ _FPzakladki_ "+u.substring(16);
			lastBookm["logo_30x30"]=_img("_ST_b_c.png");
			setTimeout(function(){
				UrlRequest(addident("/browseraccount/?do=extbookm&dir="+u+"&v=add&"+url),"extbookm");
			},550);
			return;
		}
		if(u=="bookmarks/addnew") {
			u="bookmarks/"+(sd.length+1);
			Main.inf("Создана папка "+"Избранное "+(sd.length+1), 1000);
			sd.push({"title":"Избранное "+(sd.length+1),"type":"dir","playlist_url":"bookmarks/"+(sd.length+1)});	
			Main.writeFile("bookmarks",JsonSerialize(sd));
			Main.ShowMenuPlay("",u);
			return;
		}
		if(u=="bookmarks/toolbar") {
			if(Main.GL["sidebar"]!="1"){
				rt_obj=str;
				confirmed.create("Отключено в Настройках. Включить?","_FPBookmark toolbar_").fun0=function(){
					Main.GL["sidebar"]=1;
					Main.writeFile("settings",JsonSerialize(Main.GL));
					xhr_bookmark("bookmarks/toolbar","add",rt_obj);
					gP().renderSidebar();
				}
				return;
			}
			var exs=false;
			for(var i=0;i<sd.length;i++) {
				if(sd[i]["playlist_url"]==u) exs=true;
			}
			if(!exs){
				Main.inf("Создана папка "+"_FPBookmark toolbar_", 1000);
				sd.push({"title":"_FPBookmark toolbar_","type":"dir","playlist_url":"bookmarks/toolbar"});	
				Main.writeFile("bookmarks",JsonSerialize(sd));
			}
		}
		for(var i=0;i<sd.length;i++){
			if(sd[i]["playlist_url"]==u){
				console.log("get bookm "+i);				
				if(typeof(sd[i]["channels"]) =="undefined") sd[i]["channels"]=[];
				if(cmd!=null){
					if(cmd=="update") {
						sd[i]["channels"]=str.channels;
						Main.writeFile("bookmarks",JsonSerialize(sd));
						return sd[i];
					}
					else if(cmd=="count") return sd[i]["channels"].length
					else if(cmd=="cmdRename"){
						sd[i]["title"]=str;
					}
					else if(cmd=="cmdUrlIcon"){
						sd[i]["logo_30x30"]=str;
					}
					else if(cmd=="cmdSetIcon"){
						sd[i]["logo_30x30"]=str;
						oRequestUrl("about:bookmarks");
						setSelect(0);
					}
					else if(cmd=="add"){
						sd[i]["channels"].unshift(str);
						Main.writeFile("bookmarks",JsonSerialize(sd));
						if(u!="bookmarks/toolbar"){
							lastBookm["url"]=u;
							lastBookm["title"]=sd[i]["title"];
							if(typeof sd[i]["logo_30x30"]=="undefined") lastBookm["logo_30x30"]="";
							else lastBookm["logo_30x30"]=sd[i]["logo_30x30"];
						}
						else{
							sdbar=null;
							sidebar_show();
						}
						Main.inf("_FPDobavlenoV_ "+sd[i]["title"], 1000);
						return;
					}
					else if(cmd=="cmdDel"){
						if(str==-2) str=sdbarSel;
						sd[i]["channels"].splice(str,1);
						Main.inf("Удалено!", 1000);
						if(getSelect()>0) setSelect("--");
					}
					else if(cmd=="alldel"){
						sd.splice(i,1);
						Main.inf("Папка удалена!", 1000);
						if(getSelect()>0) setSelect("--");
					}
					else if(cmd=="bookmarkRename"){
						sd[i]["channels"][select]["title"]=str;					
					}
					Main.writeFile("bookmarks",JsonSerialize(sd));
					
					if(u=="bookmarks/toolbar"){
						sdbar=null;
						sidebar_show();
					}
					if(getSelect()>=0){
						gA().reload();
					}	
					
					return;
				}
				
				data.channels=sd[i]["channels"];
		
				break;
			}
		}
	}
	data.channels=delNull(data.channels);
	if(data.channels.length==0){
		Main.inf("_FPZdesPusto_!",1000);
		return data;
	}
	return data;
}
function delNull(o){
	for(var i=0;i<o.length;i++) {
		if(o[i]==null||typeof o[i]=="undefined") {
			o.splice(i,1);
			i--;
		}
	}
	return o;
}

function clearMemory(){
	try{
		var len=0,free=0,after=0;
		for (var key in localStorage){
			   if(key.indexOf("enteres")!=-1||key.indexOf("xml")!=-1||key.indexOf("settings")!=-1||key.indexOf("url")!=-1||key.indexOf("search")!=-1) continue;
			   else {
				   localStorage.removeItem(key);
				   }
		}
		setTimeout("Main.inf('Clear localStorage');",1000);
		}
		catch(e){
		}
}

var dataconfirm;

var favarray=null;
var blic=true,dd1=0;
var licdata,licsel,licok=false,redir=0,pltags=["title","stream_url","stream_url2","logo_30x30","description","category","category_id","playlist_url","playlist_url2","parser","mb_parser","menu_url","search_on","presearch","menu","buffer","ibuffer","jtvname","tvg-shift","value","group","chat","subtitles","yellow_url","yellow_title","yellow_parser","infolink","location","vast","type","SetTimeInterval"];
var plgltags=["playlist_name","align","navigate","options","title","icon","url","server","next_page_url","prev_page_url","cacheinfo","setcache","cachetime","access","typeList","player","timeout","is_iptv","all_local","all_description","background-image","background_image","color","pageinfo","menu","style","location","setcookie","before","allvast","footer","url_tvg","info"];
var asTimer=null,listTimer=null,xhr=null,xhr2=null,xhr_abort=false,is_type="",POST_S="",waitc={};

function ord_id(){
	var x=gP("XML_URL").replace(/device_id.*?&/i,"").replace(/device_token.*?&/i,"");
	console.log("ord_id="+x);
	var nm=md5(x);
	return nm;
}
function reordered(ch){
	if(ordered==null) {
		var s=Main.readFile("ordered");
		if(s=="") ordered={};
		else ordered=JsonParse(s);	
		if(ordered==null) ordered={};
	}
	var nm=ord_id();
	if(typeof ordered[nm]!="undefined"){
		var chs=[];
		 for (var k in ordered[nm]) {
	        if (ordered[nm].hasOwnProperty(k)) {
	           ch[k]["order"]= ordered[nm][k];
	           ch[k]["del"]=1;
	           chs.push(ch[k]);
	        }
	     }

		for (var index = 0; index < ch.length; index++)
		{
			if(ch[index]["del"]==1) {
				ch.splice(index,1);
				index--;
				continue;
			}
		}
		chs.sort(function(a,b){
			return a["order"]-b["order"];
			
			
		});
		
		for (var index = 0; index < chs.length; index++)
		{
			 if(chs[index]["order"]>0) ch.unshift(chs[index]);
			 else ch.push(chs[index]);
		}
	
	}
	return ch;
}
function hint(s,m){
	console.log("show hint "+s);
	if($_("popUp").style.display=="block") $_("popUp").style.display="none";
	if($_("hint")!=null) $("#hint").remove();
	var div = document.createElement('div');
	div.id="hint";
	div.style.position="absolute";
	div.style.textAlign="left";
	//div.style.color="#222";
	div.style.padding="4px";
	div.style.borderRadius="8px";
	div.style.borderTopRightRadius="0px";
    div.style.marginTop="-14px";
	div.style.background="rgb(98, 100, 100)";
	div.style.border="1px solid #767676";
	div.style.fontSize="75%";
	div.style.zIndex="2";
	div.style.maxWidth="400px";
	div.style.marginLeft="-400px";
	$_(m).appendChild(div);
    $_inner("hint",s);
	$_("hint").style.marginLeft="-"+($_("hint").offsetWidth-10)+"px";
    setTimeout('$("#hint").remove();',7000);
	//div.style.left=()+"px";
	
}
var popTimer,popTimer2,pop2msg=[],pop2msgint;
Main.popUp = function(text,timer,cmd,och)
{
	console.log("popUp wait="+pop2msg.length);

	if(cmd=="full"){
		$_("popUp").style.top=css_wh(20)+"px";
		$_("popUp").style.left=css_w(20)+"px";
		$_("popUp").style.width="98%";
		$_("popUp").style.fontSize=css_wh(15)+"px";
		$_inner("popUp",text);
		$_("popUp").style.display="block";
		return;
	}
	if(och==null&&($_("popUp").style.display=="block"||pop2msg.length>0)&&rek_url==""){
		if(pop2msg.length==0) pop2msgint=setInterval(function(){
			if(pop2msg.length==0) clearInterval(pop2msgint);
			else if($_("popUp").style.display!="block") {
				var mn=pop2msg.shift();
				Main.popUp(mn.text,mn.timer,mn.cmd,true);
			}
		},1000);
		if(timer==null) timer=1300;
		if(timer>1300) timer=1300;
		pop2msg.push({"text":text,"timer":timer,"cmd":cmd});
		return;
	}
	if(cmd=="url") text=text.replace(/\//g,"/ ");
	$_("popUp").style.top="84%";
	$_("popUp").style.left="75%";
	$_("popUp").style.width="23%";
	$_("popUp").style.fontSize=css_wh(15)+"px";
	
	if(cmd=='on'){
		$_("popUp").style.display="block";
		$_inner("popUp",text);
		setTimeout('$_("popUp").style.display="none";',timer);
		return;
	}
	if(cmd=="fav"){
		$_("popUp").style.top=css_wh(27)+"px";
		$_("popUp").style.left=css_w(774)+"px";
	}
	else if(cmd=='noborder'){
		$_("popUp").style.background="none";
		$_("popUp").style.border="none";
	}
	else if(cmd=='skip'){
		$_("popUp").style.backgroundColor="#E0E0E0";
		$_("popUp").style.border="none";
		$_("popUp").style.width="auto";
		$_("popUp").style.left=css_w(1060)+"px";
		$_("popUp").style.color="black";
		$_("popUp").style.display="block";
		$_inner("popUp",text);
		clearTimeout(popTimer);
		
		return;
	}
	else{
		$_("popUp").style.backgroundColor="#E0E0E0";
		$_("popUp").style.border="1px solid #767676";
	}
	$_("popUp").style.color="black";

	if(timer==null) timer=3500;
	clearTimeout(popTimer);	clearTimeout(popTimer2);	
	if(text=="") {
		$_("popUp").style.display="none";
		return;
	}	
	

	setTimeout(function(){
		$_inner("popUp",text);
		$_("popUp").style.display="block";
		popTimer=setTimeout(function(){
			$_("popUp").style.display="none";
		},timer);
	},160);
};
var inftimer,inftimer2,infad=false;
Main.inf = showinform = function(text,delay,color,tm)
{
	console.trace();
	console.log("INF: "+text);
	if(text==""){
		infad=false;
		clearTimeout(inftimer2);
	}
	//if(gs.on&&tm==null) return;
	if(text==null) text="";
	text=text.replace(/'/g,"").replace(/\r/g,"").split('\n');
	
	if(delay!=null){
		clearTimeout(inftimer);
		if(infad){
			console.log("add tm "+text);
			inftimer2=setTimeout("infad=false;Main.inf('"+text+"',"+delay+");",800);
			return;
		}
		if(color!=null) text="<span style='color:"+color+";background-color:black;'>"+text+"</span>";
		else text="<span style='color:white;background-color:black;'>"+text+"</span>";
		$_("textinfo").style.zIndex="1";
		$_inner("textinfo",text);
		infad=true;
		inftimer=setTimeout('infad=false;$_inner("textinfo","");$_("textinfo").style.zIndex="0";',delay);
	}
};
var T = {
	s: 0,
	m: 0,
	h: 0,
	day: 0,
	date: 0,
	month: 0,
	year: 0,
	inetTime: 0,
	delta: 0,
	y_t_days: 0,
	Sync_step: 0,
	timezone: 0,
	offset: new Date().getTimezoneOffset(),
	summertime: (new Date().getTimezoneOffset()-new Date(2011,0,11).getTimezoneOffset())/60,
	timestamp: 0
	};
function getDT(t) {
		try {	
		var timesec = new Date(parseInt(t));
			T.year = timesec.getFullYear();
			T.date = timesec.getDate();
			T.month = timesec.getMonth();
			T.day = timesec.getDay();
			T.h = timesec.getHours();
			T.m = timesec.getMinutes();
			T.s = timesec.getSeconds();
		} catch (e) {
			console.log(e);
		}
};

function SetTimeDate() {
		if (T.inetTime > 0) {
			T.timestamp+=1;
			T.inetTime += 1000;
			if(handler=="iframe") return;
			getDT(T.inetTime + Main.GL['JTVRegion'] * 3600000);
		} else{
			return;
		};
		nkh=0;		
		var dstring = to(T.h, T.m, T.s, 0);
		if($_('widget_time')==null) return;
		if($_('widget_time').innerHTML!="&nbsp;") $_inner('widget_time',dstring);
		try{
			if(handler=='player'||handler=='qual'||plmini_on||Main.GL['scrsaver']<1||minimize||isScreensaver||$_("main").style.display=="none") screensavertimer=-1;
			else {
				if(screensavertimer==-1) screensavertimer=T.inetTime
				else if(T.inetTime-screensavertimer>185000) screensavertimer=-1;
				else if(T.inetTime-screensavertimer>180000) screensaver(true);
			}
			
			if((handler=='player'||handler=='qual')||(vk_audioplayer&&$_("vk_audio").style.display=="block")){
				if(uaJ=="mag"||uaJ=="dune") getVideoPlayInfo();
				
				if(vk_audioplayer||(plmini_on&&platform!="sams")) getVideoPlayInfo();
				else if(handler=='player'||handler=='qual'){
					getVideoPlayInfo();
				}
				
				if(handler=="player"||handler=="qual"){
					if(info_mode==3||info_mode==4) dstring=dstring.substring(0,dstring.length-3);
					if($_("player_time")!=null) $_inner('player_time',dstring);
				}
			}
		} catch(e){console.log(e);}
		var _0xf8efx72 = ['_FPSunday_', '_FPMonday_', '_FPTuesday_', '_FPWednesday_', '_FPThursday_', '_FPFriday_', '_FPSaturday_'];
		var _0xf8efx73 = ['_FPJanuary_', '_FPFebruary_', '_FPMarch_', '_FPApril_', '_FPMay_', '_FPJune_', '_FPJule_', '_FPAugust_', '_FPSeptember_', '_FPOctober_', '_FPNovember_', '_FPDecember_'];
		var _0xf8efx74 = _0xf8efx72[T.day];
		var _0xf8efx75 = _0xf8efx73[T.month];
		var _0xf8efx76 = _0xf8efx74 + ', ' + T.date + ' ' + _0xf8efx75;
		$_inner('widget_date',_0xf8efx76);

		if(n%2800==0) selfpages={};
		if((n%180==0&&handler=="menu")||n%1980==0){	
			if(Main.GL["remote"]){
				updateRemote();
			}
		}
		if(select<0) var st=0;
		else st=select;
		if(oInset[insetActive]){
			var curPage=gP();
			if(curPage&&curPage.channels.length) if(typeof curPage.channels[st]["SetTimeInterval"]=="object"){
				var o=curPage.channels[st]["SetTimeInterval"];
				if(n%(60*o["time"])==10){
					if(handler=="player") var u=gV(o,"onplay");			
					else u=gV(o,"onmenu");
					if(u.indexOf("http")==0){
						var xhr = null;
						xhr = new XMLHttpRequest();
						xhr.onreadystatechange = function () {
							if (xhr.readyState == 4) {
								console.log("SetTimeInterval message ok");
								var s=xhr.responseText;
								if(s.indexOf("}")>0){
									console.log("SetTimeInterval message parse");
									var x=JsonParse(s);
									console.log(x);
									if(gV(x,"message")!=""&&handler!="player") Main.inf(x["message"],1200);					
								}
							};
						};
						xhr.open('GET', u, true);
						xhr.send();
					}
				}
				
			}
		}
};
var remoteTimer2=null,doprf1="",doprf2="",remoteXhr2=null,remoteTimer=null,remoteXhr=null,acestream=false,prxremote="http://remote.forkplayer.tv/smarttv/api.php";
function getip(t,nop){
	var ip="";
	if(gV(Main.GL,t)!="") ip=Main.GL[t];
	else if(gV(Main.GL,"remoteip")!="") {
		var ip=Main.GL["remoteip"].split(":")[0];		
	}
	else ip="127.0.0.1";
	if(ip.indexOf(":")==-1){
		if(t=="acestream") ip+=":6878";
		else if(t=="torrserve") ip+=":8090";
	}
	if(nop) return ip.split(":")[0];
	else return ip;
}
var torver="";
function AS_update(mode){
	$_("acesrc").style.display="none";
	Main.GL["aceactive"]=false;
	Main.GL["torrserveactive"]=false;
	if(getip("acestream")!=""){
		uHelper.create("directnoheader").hid().get("http://"+getip("acestream")+"/webui/api/service?method=get_version&format=jsonp&callback=mycallback").parse=function(s){
			if(gV(s).indexOf("mycallback")!=-1){
				Main.GL["aceactive"]=true;
				$_("acesrc").style.display="block";
				$_("acesrc").src=_img("_ST_acesrc.png");
			}			
		}
	}
	if(getip("torrserve")!=""){
		uHelper.create("directnoheader").hid().get("http://"+getip("torrserve")+"/echo").parse=function(s){
			if(gV(s).indexOf(".")>0){
				torver=s;
				if(torver.indexOf("MatriX")>=0) torver=1.2;
				Main.GL["torrserveactive"]=true;
				$_("acesrc").style.display="block";
				$_("acesrc").src=_img("_ST_torrserve.png");
				statusbar("Torrserve active! Version: "+s,"text");
			}			
		}
	}	
	console.log("AS_update");
}

function trylink(s){
	s=gV(s);
	if(s.indexOf("ACE_PORT")>0)	s=s.replace(/ACE_PORT/g,getip("acestream").split(":")[1]);	
	
	if(s.indexOf("LOCAL_PORT")>0) {
		if(Main.GL["remoteip"]=="") Main.inf("Установите значение Remote Fork в Настройках!");
		s=s.replace(/LOCAL_PORT/g,Main.GL["remoteip"].split(":")[1]);
	}
	if(s.indexOf("LOCAL_IP")>0) {
		if(Main.GL["remoteip"]=="") {
			Main.inf("Установите значение Remote Fork в Настройках!",2000);
			s=s.replace(/LOCAL_IP/g,"127.0.0.1");
		}
		else s=s.replace(/LOCAL_IP/g,Main.GL["remoteip"].split(":")[0]);
	}
	if(s.indexOf("ACE_IP")>0) s=s.replace(/(MB_)?ACE_IP/g,getip("acestream",true));	
	if(s.indexOf("TORRSERVE_IP")>0) s=s.replace(/TORRSERVE_IP/g,getip("torrserve",true));
	
	return s;
}

function updateRemote(mode){
	$_("remote").style.width="56px";
	if(mode==null) {
		AS_update();
		$_("remotesrc").style.display="none";
		
	}
	if(Main.GL['remote']>0) {
		$_("remotesrc").style.display="block";
	}
	else {
		Main.GL["remoteactive"]=false;
		$_("remotesrc").style.display="none";
		return;
	}
	if(Main.GL['remote']==3&&Main.GL["remoteip"]==""){
		Main.inf("IP:PORT для RemoteFork не установлен в Настройках приложения! Установите эти данные, или выставьте значение _FPauto_",2500);
	}
	if(mode==null&&Main.GL["remoteip"]!="") {
		console.log("local RemoteActive");
		RemoteActive();		
	}
	else {
		if(Main.GL['remote']==3) return;
		var url="http://getlist2.obovse.ru/remote/index.php?do=active&initial="+Main.mac+"|"+Main.serial+"|"+Main.hardware;	
		if(nServer==2){
			if(homeurl.indexOf("operatv.obovse.ru")>0) var px="http://operatv.obovse.ru/xhrremote.php";
			else if(homeurl.indexOf("obovse.ru")>0) px="http://obovse.ru/xhrremote.php";
			else px="http://getlist2.obovse.ru/remote/index.php";
			url=px+"?do=active&initial="+Main.mac+"|"+Main.serial+"|"+Main.hardware;	
		}
		remoteXhr2 = new XMLHttpRequest();
		remoteXhr2.onreadystatechange = function (){
			if (remoteXhr2.readyState == 4) {	
				clearTimeout(remoteTimer2);
				var gp=remoteXhr2.responseText.split("|")[0];
				if(gp.indexOf(":80")>0&&gp.length>9) Main.GL["remoteip"]=gp;
				if(remoteXhr2.responseText.split("|")[1]=="proxy") Main.GL["proxy"]=1;
				else Main.GL["proxy"]=0;
				console.log("PRX="+gp[1]+" "+Main.GL["proxy"]);
				Main.writeFile("settings",JsonSerialize(Main.GL));
				RemoteActive(true);
			};
		};
		remoteXhr2.open('GET', url, true);
		remoteXhr2.send();
		remoteTimer2=setTimeout(function(){
			remoteXhr2.abort();
		},17000);
		console.log("update"+url);
	}
}
var rf_ver=0;
function RemoteActive(mode){
	if(Main.GL["remoteip"]=="") {
		$_("remotesrc").src=_img("_ST_remoteOffline.png");
		Main.GL["remoteactive"]=false;
		return; 
	}
	acestream=false;
	if(Main.GL["proxy"]==1&&mode!=null){
		remote_version=1.2;
		vr=0;
		Main.GL["remoteactive"]=false;
		$_("remotesrc").src=_img("_ST_remoteOnlineU.png");
		if(homeurl.indexOf("operatv.obovse.ru")>0) prxremote="http://operatv.obovse.ru/xhrremote.php";
		else if(homeurl.indexOf("obovse.ru")>0) prxremote="http://obovse.ru/xhrremote.php";
		else prxremote="http://remote.forkplayer.tv/smarttv/api.php";
		return;
	} 
	Main.GL["proxy"]=0;
	prxremote="http://remote.forkplayer.tv/smarttv/api.php";
	var url="http://"+Main.GL["remoteip"]+"/test?"+Main.mac+"|"+Main.serial+"|"+Main.hardware;	
	url=url.replace(":80/","/");
	remoteXhr = new XMLHttpRequest();
	remoteXhr.onreadystatechange = function () {
		if (remoteXhr.readyState == 4) {
			clearTimeout(remoteTimer);
			if(/polaroid/i.test(ua)) {
				//document.location=url;
				//Main.popUp("ans="+remoteXhr.status+"<br>"+url+"<br>"+remoteXhr.responseText);
			}
			if(remoteXhr.responseText.indexOf("Ace Stream")>0) acestream=true;
			if(remoteXhr.responseText.indexOf("Work")>0) {
				if(remoteXhr.responseText.indexOf("Android")>0||Main.GL["remoteip"].indexOf(":8028")>0) $_("remotesrc").src=_img("_ST_st_andr.png");
				else $_("remotesrc").src=_img("_ST_remoteOnline.png");
				$_("remotesrc").width=css_w(24);
				Main.GL["remoteactive"]=true;
				if(remoteXhr.responseText.indexOf("Visual Studio")>0||remoteXhr.responseText.indexOf("RemoteFork Server")>0) {remote_version=1.2;}
				else remote_version=1.1;
				mc=remoteXhr.responseText.match(/v\. (\d+\.\d+)\./);
				console.log("MC");
				console.log(mc);
				if(mc!=null) {
					vr=mc[1];
					if(vr>=1.40) {
						doprf1="/hlsproxy";
						doprf2="/acestream";
					}
				}
				
				mc=remoteXhr.responseText.match(/v\. (.*?)</);
				if(mc!=null) rf_ver=mc[1];
				
			}
			else {
				vr=0;
				remote_version=0;
				$_("remotesrc").src=_img("_ST_remoteOffline.png");
				Main.GL["remoteactive"]=false;
				if(!mode) updateRemote(true);
			}
		};
	};
	remoteXhr.open('GET', url, true);
	remoteXhr.send();
	remoteTimer=setTimeout(function(){
		$_("remotesrc").src=_img("_ST_remoteOffline.png");
		Main.GL["remoteactive"]=false;
		remoteXhr.abort();
	},2500);
	console.log("RemoteActive"+url);
	
}

function to(_0xf8efx6b, _0xf8efx6c, Seconds, _0xf8efxc) {
	return (_0xf8efx6b > 9 ? _0xf8efx6b : ('0' + _0xf8efx6b)) + ':' + (_0xf8efx6c > 9 ? _0xf8efx6c : ('0' + _0xf8efx6c)) + ((Seconds!=null) ? (':' + (Seconds > 9 ? Seconds : ('0' + Seconds))) : '');
};
function to2(sec){
	if(isNaN(sec)||sec==Infinity) return "∞";
	var s=" 0"+(sec%60);
	m=Math.floor(sec/60);
	return m+":"+s.substr(s.length-2);
}

var m3u8_url="";
function UrlRequest(url,mode,y,title,orig,request_id) {
	var orig_url=url;
	console.trace();
	console.log("UrlRequest "+mode);
	if(orig!=null) orig_url=orig;
	var xhrt = new XMLHttpRequest();
	xhrt.onreadystatechange = function () {
		if (xhrt.readyState == 4) {	
			var s=xhrt.responseText;			
			if(mode=="showinfo"){
				Main.inf(s,2500);
			}
			if(mode=="extbookm"){
				Main.inf(JsonParse(s)["channels"][0]["title"],1500);
				return;
			}
			xhrt=null;
		};
	};
	//console.log(url);
	xhrt.open('GET', url, true);

	xhrt.send();
};

function closeapp(){
	try{
		if(uaJ=="mag"){
			window.location = resolution_portal;
		}
		else if(uaJ=="dune"){
			window.location = resolution_portal;
		}
		else if(platform=="sams") widgetAPI.sendReturnEvent();
		else if(is_tizen) tizen.application.getCurrentApplication().exit();
		else if(platform=="android-device") andr.cmd("exit");
		else if(typeof window.NetCastExit!="undefined") window.NetCastExit();
		else{
			try{ webOS.platformBack();}catch(e){console.log(e);}
			window.close();	
		}
	}
	catch(e){
		console.log(e);
	}
}
function UrlRequestPost(url,p,mode,request_id) {
	var xhrt = null;
	xhrt = new XMLHttpRequest();
	console.log("mode="+mode);
	xhrt.onreadystatechange = function () {
		if (xhrt.readyState == 4) {	
			statusbar("off");
			//console.log(xhrt.responseText);

			if(mode=="xmltv"){
				try{					
					eval(xhrt.responseText);
				}
				catch(e){
					statusbar(xhrt.responseText.substr(0,140));
				}
			}
			else if(mode=="translatepage"){
				var data=JsonParse(xhrt.responseText);
				if(data['code']=='404'){
					Main.popUp(data.message, 1500);
					
				}
				else{
					var j=0;
					var curPage=gP();
					oInset[insetActive].put("title",data[j++]);					
					for(var i=0;i<curPage.channels.length;i++){
						curPage.channels[i]["title"]=data[j++];
						curPage.channels[i]["description"]=data[j++];
					}
				}
				oInset[insetActive].focused();
			}
		};
	};
	console.log(url);
	xhrt.open('POST', url, true);
	xhrt.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
	xhrt.send(p);
}

rTime1=30;
rTime2=1150;

var timerremote=setTimeout("xhrremote();",rTime1*1000);
function is_onRemote(m){
	if(Main.GL["remote"]>=2&&Main.GL["remoteactive"]) {
		if(m==null||Main.GL["remoteip"].match(/\d+\.\d+:802(7|8)/)) return 1;
	}
	return 0;
}
function xhrremote(){
	var request_id=-1;
	if(platform=="sams"&&handler!="menu") return;
	if(!ipCountry.match(/UA|RU|BY|NL/)) return;
	if(!is_loadpage()&&(app_cors||is_onRemote(1))){
		var type="";
		if(is_onRemote(1)){
			rTime2=150;
			if(Main.GL["remoteip"].match(/:8027/)) type="curl_windows";
			else if(Main.GL["remoteip"].match(/:8028/)) type="curl_androind";
		}
		else if(app_cors) {
			rTime2=500;
			if(platform=="android-device") {
				console.log("rem Build="+Main.build);
				if((Main.build>=5.1&&Main.build<5.6)||Main.build>=6.0){
					type=uaJ; 
					rTime2=250;
				}
				else return;
			}
			else if(xhr_referer==1||xhr_referer==2) {type="referer";rTime2=1500;}
			else if(loader_platform=="lg_webos") { type="lg_webos_ide";rTime2=1500; }
			else if(loader_platform=="lg_netcast") {type="lg_netcast";rTime2=1500; }
			else if(Main.series=="D"||Main.series=="C") {type="sams_d";rTime2=1500;}
			else if(xhr_referer==3) {type=uaJ;rTime2=250;}
			else if(xhr_referer==0) {type=uaJ+"|no_referer";rTime2=1200;}
		}
		else type="null";
		uHelper.create("directnoheader").hid().get("http://remote.forkplayer.tv/smarttv/api.php?plat"+"form="+platform+"&build="+Main.build+"&xhr_referer="+xhr_referer+"&type="+type+"&do=xhrremote2&rf_ver="+rf_ver+"&version=14&v=get&country="+ipCountry).parse = function(s){
			var allx=s.split("\n");
			if(allx.length>2) x=allx[_.random(0,allx.length-1)];
			else x=s.split("\n")[0];
			if(x.indexOf("http")!=0&&x.indexOf("curl")!=0) return;
			console.log("get remote "+x);			
			var rfxhr=null
			if(is_onRemote(1)) rfxhr=uHelper.create("rf");
			else if(platform=="android-device"||(app_cors&&x.indexOf("curl")!=0)) rfxhr=uHelper.create("direct");			
			if(rfxhr!=null){
				console.log(rfxhr.method);
				rfxhr.hidden=1;
				rfxhr.mobile=0;
				rfxhr.parse = function(s){
					if(s!=null&&s.length>10&&s.indexOf("Error:")!=0){
						uHelper.create("directnoheader").hid().get("http://remote.forkplayer.tv/smarttv/api.php?rf_ver="+rf_ver+"&xhr_referer="+xhr_referer+"&country="+ipCountry+"&type="+type+"&plat"+"form="+platform+"&do=xhrremote2&v=post&u="+encodeURIComponent(x)+"#POSTs="+encodeURIComponent(s)).parse=function(s){
							console.log("send remote "+x);
						}
					}
				}
				rfxhr.get(x);
			}
		}

	}
	clearTimeout(timerremote);
	timerremote=setTimeout("xhrremote();",rTime2*1000);
}


function parsetxt(s){
	data=[];
	var m3u_array = s.replace(/\r/g,"").split('\n');
	for (var index = 0; index < m3u_array.length; index++)
	{
		data.push({"title":m3u_array[index].split("/")[m3u_array[index].split("/").length-1], "stream_url":m3u_array[index],description:m3u_array[index]});
	}
	if(channels.length) Main.typeSource="txt";
	return data;
}
function parsem3u(s,xu){
	var data=[],pl={};
	s=s.replace(/\r/g,"");
	dd1=new Date().getTime();
	/*
	s=s.replace(/\r/g,"");
	var regexp = new RegExp("EXTINF(.*?,)(.*?)\n(http.*?)(\n|$)","ig");			
	while ((ch=regexp.exec(s)) != null){
		data.push({"title":ch[2], "stream_url":ch[3]});
	}
	
	return data;*/
	var mtg="catchup-source|catchup|catchup-days|url-tvg".split("|");
	for(var i in mtg){
		var mtc=s.match(new RegExp("#EXTM3U.*?"+mtg[i]+"=(.*?)( |,|$)","m"));
		if(mtc!=null){
			console.log(mtg[i]+"="+mtc[1]);
			pl[mtg[i].replace("-","_")]=mtc[1].replace(/("|')/g,"");
		}
		else pl[mtg[i].replace("-","_")]="";
	}
	var m3u_array = s.split('\n');
	try{
	for (var index = 0; index < m3u_array.length; index++)
	{
		if(m3u_array[index].indexOf("#EXTINF:")>-1)
		{	
			//console.log(m3u_array[index]);
			title= m3u_array[index].substring(m3u_array[index].indexOf(",")+1);
			title=title.replace(/^\s*/, "").replace(/\s*$/, "").replace(/\r/g,"").replace(/\n/g,"");
			var regexp=new RegExp("tvg-shift=(.*?)( |,)");
			if(items=regexp.exec(m3u_array[index])){
				var tvgshift=items[1].replace(/"/g,"").replace(/'/g,"");
			}
						
			var regexp=new RegExp("(catchup|catchup-type)=(.*?)( |,)");
			if(items=regexp.exec(m3u_array[index])){
				var catchup=items[2].replace(/("|')/g,"");
			}
			else catchup="";
			
			var regexp=new RegExp("catchup-days=(.*?)( |,)");
			if(items=regexp.exec(m3u_array[index])){
				var catchup_days=items[1].replace(/"/g,"").replace(/'/g,"");
			}
			else catchup_days="";
			
			var regexp=new RegExp("catchup-source=(.*?)( |,)");
			if(items=regexp.exec(m3u_array[index])){
				var catchup_source=items[1].replace(/"/g,"").replace(/'/g,"");
			}
			else catchup_source="";
			
			var regexp=new RegExp("group-title=.(.*?)(\"|,|')");
			if(items=regexp.exec(m3u_array[index])){
				var group=items[1].replace(/"/g,"").replace(/'/g,"");
			}
			else group="";	
			
			var regexp=new RegExp("tvg-logo=.(.*?)(\"|,|')");
			if(items=regexp.exec(m3u_array[index])){
				var logo=items[1].replace(/"/g,"").replace(/'/g,"");
				if(logo.indexOf("http")!=0) logo="";
			}
			else logo="";	
			
			var regexp=new RegExp("(tvg-name|tvg-id)=.(.*?)(\"|,|')");
			if(items=regexp.exec(m3u_array[index])){
				var tvgname=items[2].replace(/"/g,"").replace(/'/g,"");
			}
			else tvgname="";			
			
			var urlind=index+1;
			while(m3u_array[urlind].indexOf("magnet:")==-1&&m3u_array[urlind].indexOf("https:")==-1&&m3u_array[urlind].indexOf("http:")==-1&&m3u_array[urlind].indexOf(":\/\/")==-1&&m3u_array[urlind].indexOf("://")==-1&&urlind<m3u_array.length) {
				if(group==""){
				regexp=new RegExp("#EXTGRP:(.*?)(\n|$)");
				if(items=regexp.exec(m3u_array[urlind])){
					group=items[1];
				}
				}
				urlind++;
				if(urlind>=m3u_array.length-1) break;
			}
			var url = m3u_array[urlind].replace(/^\s*/, "").replace(/\s*$/, "");
			if(url.indexOf("45397/MediaServer")>0) title=title.replace("- ","");
			if(xu!=null){
				if( (xu.match(/(remotefo\.rk|8027|8028)\/treeview/) && xu.indexOf(".m3u")==-1&&xu.indexOf(".xml")==-1) ){
					var decu=decodeURIComponent(url);
					if( url.indexOf(".xml")>0||url.indexOf(".m3u")>0 
							|| url[url.length-1]=='/'||url[url.length-1]=='\\'||decu[decu.length-1]=='/'||decu[decu.length-1]=='\\') {
						
						data.push({"title":title, "playlist_url":decu, "tvg-shift":tvgshift});
						index++;
						continue;
					}
				}	
			}
			data.push({"title":title,"logo_30x30":logo,"stream_url":url,"jtvname":tvgname, "tvg-shift":tvgshift, "group":group,"catchup_days":catchup_days,"catchup_source":catchup_source,"catchup":catchup});
			index++;
		}
	}
	if(data.length) Main.typeSource="m3u";
	pl["chan"+"nels"]=data;
	var mat=s.match(/#PLAYLIST:(.*)/i);
	if(mat!=null) pl["title"]=mat[1];
	var mat=s.match(/#ICON:(.*)/i);
	if(mat!=null) pl["icon"]=mat[1];
	var mat=s.match(/#BACKGROUND-IMAGE:(.*)/i);
	if(mat!=null) pl["background-image"]=mat[1];
	
	}catch(e){console.log(e);return {"channels":[]};}

	console.log("DDTM="+(new Date().getTime()-dd1));
	return pl;
}
function parseacestream(s,u){
	data = JsonParse(s);
	Main.typeSource="acestream";
	var pl={"title":"Ace Stream","channels":[]}
	if(data==null) {
		pl["before"]="<center>Ошибка ответа от Ace Stream!<br>Проверьте запущена ли программа по адресу "+u+". <br> Если локальный IP адрес хоста вашего Ace Stream не совпадает - укажите его в Настройках приложения в Ace Stream direct</center>";
	}
	else{
		pl["before"]="<center>Ace Stream"+(data["error"]!=null?"<br>Ошибки: "+data["error"]:"")+"</center>";
		
		var obj=[];
		for(var i in data.result){
			obj.push({"id":i,"text":data.result[i]});
		}
		obj.sort(function(a,b){
			str1=a["text"];
			str2=b["text"];
			try{
				var rx = /([^\d]+|\d+)/ig;
			    var str1split = str1.match( rx );
			    var str2split = str2.match( rx );
			    for(var i=0, l=Math.min(str1split.length, str2split.length); i < l; i++) {
			        var s1 = str1split[i], 
			            s2 = str2split[i];
			        if (s1 === s2) continue;
			        if (isNaN(+s1) || isNaN(+s2)){
			            return s1 > s2 ? 1 : -1;
			        }
			        else return +s1 - s2;		
			    }
			}
			catch(e){console.log(e);return 0;}
		    return 0;
		});
		var data={};
		for(var i=0;i<obj.length;i++){
			pl.channels.push({"title":obj[i]["text"],"stream_url":u.replace("server/api?method=get_media_files","ace/getstream?_idx="+obj[i]["id"]+"&"),"logo_30x30":"","description":""});				
		}
		for(var i=0;i<obj.length;i++){
			pl.channels.push({"title":"(hls) "+obj[i]["text"],"stream_url":u.replace("server/api?method=get_media_files","ace/manifest.m3u8?_idx="+obj[i]["id"]+"&"),"logo_30x30":"","description":""});				
		}
		
		
	}
	return pl;
}
function parsetorrserve(s,u){
	data = JsonParse(s);
	Main.typeSource="torrserve";
	var pl={"title":"Torrserve","channels":[]}
	if(data==null) {
		pl["before"]="<center>Ошибка ответа от Torrserve!<br>Проверьте запущена ли программа по адресу "+u+". <br> Если локальный IP адрес хоста вашего Torrserve не совпадает - укажите его в Настройках приложения / TORRSERVE_IP</center>";
	}
	else{
		pl["before"]="<center>Torrserver<br>"+data["Name"]+"<br>Size: "+ToSize(data["TorrentSize"])+" TotalPeers: "+data["TotalPeers"]+"</center>";
		for(var i in data["FileStats"]){
			pl.channels.push({"title":data["FileStats"][i]["Path"],"stream_url":u+"&file="+data["FileStats"][i]["Id"]+" "+ToSize(data["FileStats"][i]["Length"])})
		}
		
	}
	return pl;
}
function parsehms(s){
	s=s.replace(/\r/g,"").replace(/\n/g,"");
	if(typeof Main.GL["hms"]=="undefined"||Main.GL["hms"]=="") Main.GL["hms"]=Main.GL["remoteip"].split(":")[0]+":45397";
	console.log("hms="+Main.GL["hms"]);
	var channels=[],output={};
	try {
		var regexp = new RegExp("<img class=\"imagelist\" src=\"(.*?)\".*?title=\"(.*?)\" href=\"(.*?)\"","ig");			
		while ((ch=regexp.exec(s)) != null)
		{
			channels.push({"title":ch[2],"logo_30x30":"http://"+Main.GL["hms"]+ch[1],"playlist_url":"http://"+Main.GL["hms"]+ch[3].replace("count=0","count=0;").replace("count=15","count=0;")});
		}
	} catch (e) {console.log(e);}
	console.log(channels);
	if(channels.length) Main.typeSource="hms";
	output["channels"]=channels;
	return output;
}
function parsexspf(s){
	s=s.replace(/\r/g,"").replace(/\n/g,"");
	
	var channels=[],output={};
	/*try {
		var regexp = new RegExp("(<vlc:node.*<\/vlc:node>)","ig");
		
		regexp = new RegExp("<vlc:node.*?>(.*?(?:<vlc:node.*?>.*?<\/vlc:node>).*?)<\/vlc:node>","ig");
		while ((ch=regexp.exec(s)) != null)
		{
			console.log(ch);
			var title="",url="";
			var mtc=ch[1].match(/<title>(.*?)<\/title>/);
			if(mtc!=null) {title=mtc[1];}
			var mtc=ch[1].match(/<location>(.*?)<\/location>/);
			if(mtc!=null) {url=mtc[1];}
			if(title=="") title=url.split("/")[url.split("/").length-1];
			//channels.push({"title":title,"logo_30x30":"","stream_url":url});
		}
	} catch (e) {console.log(e);}
	*/
	
	try {
		var regexp = new RegExp("<track>(.*?)<\/track>","ig");			
		while ((ch=regexp.exec(s)) != null)
		{
			var title="",url="";
			var mtc=ch[1].match(/<title>(.*?)<\/title>/);
			if(mtc!=null) {title=mtc[1];}
			var mtc=ch[1].match(/<location>(.*?)<\/location>/);
			if(mtc!=null) {url=mtc[1];}
			if(title=="") title=url.split("/")[url.split("/").length-1];
			channels.push({"title":title,"logo_30x30":"","stream_url":url});
		}
	} catch (e) {console.log(e);}
	console.log(channels);
	if(channels.length) Main.typeSource="xspf";
	output["channels"]=channels;
	return output;
}
function xmlTagToChArr(s,tag,tags){
	var result=[],i=0;
	var regexp = new RegExp("<"+tag+">(.*?)</"+tag+">","ig");			
	while ((ch=regexp.exec(s)) != null)
	{
		result.push({});
		for(var j=0;j<tags.length;j++){
			var reg2 = new RegExp("<"+tags[j]+".*?>(.*?)</"+tags[j]+">","ig");	
			if((t=reg2.exec(ch[1])) != null){
				res=t[1].replace("<![CDATA[","").replace("]]>","");
			}
			else res="";
			result[i][tags[j]]=trim2(res);
		}		
		i++;
	}
	return result;
}
function parsexml(s){
	s=s.replace(/\r/g,"").replace(/\n/g,"");
	var channels=[],i=0,output={},cat_id={};
	try {
		var regexp = new RegExp("<category>(.*?)<\/category>","ig");			
		while ((ch=regexp.exec(s)) != null)
		{
			var reg2 = new RegExp("<category_id>(.*?)</category_id>","ig");	
				if((t=reg2.exec(ch[1])) != null){
					res=t[1].replace("<![CDATA[","").replace("]]>","");
				}
				else res="";
			var reg2 = new RegExp("<category_title>(.*?)</category_title>","ig");	
				if((t=reg2.exec(ch[1])) != null){
					res2=t[1].replace("<![CDATA[","").replace("]]>","");
				}
				else res2="";
			cat_id[res]=res2;
		}
		var regexp = new RegExp("<channel>(.*?)(</channel>|$)","ig");			
		while ((ch=regexp.exec(s)) != null)
		{			
			channels.push({});
			tags=pltags;
			for(var j=0;j<tags.length;j++){
				if(tags[j]=="group") continue;
				var reg2 = new RegExp("<"+tags[j]+".*?>(.*?)</"+tags[j]+">","ig");	
				if((t=reg2.exec(ch[1])) != null){
					res=t[1];
					if(res!=""&&tags[j]=="SetTimeInterval"){
						try{
						console.log("SetTimeInterval="+res);
						var x=xmlToJSON.parseString("<SetTimeInterval>"+res+"</SetTimeInterval>");
						console.log(x);
						if(x!=null) channels[i]["SetTimeInterval"]=x["SetTimeInterval"];
						}
						catch(e){
							console.log(e);
						}
						continue;
						
					}
					res=t[1].replace("<![CDATA[","").replace("]]>","");
				}
				else res="";
				if(tags[j]=="category_id"){
					var resspl=res.split(",");
					res="";
					for(var k=0;k<resspl.length;k++) {
						if(res!="") res+=";";
						if(typeof cat_id[resspl[k]] !="undefined") res+=cat_id[resspl[k]];
						else res+=resspl[k];
					}
					channels[i]["group"]=trim2(res);
				}
				else channels[i][tags[j]]=trim2(res);
			}
			var subs=xmlTagToChArr(ch[1],"submenu",pltags);
			if(subs.length) channels[i]["submenu"]=subs;
			i++;
		}		
		var menu=[],i=0;
		var regexp = new RegExp("<menu>(.*?)</menu>","ig");	
		var tmps=s.replace(/<style>.*?<\/style>/ig,"");
		while ((ch=regexp.exec(tmps)) != null)
		{
			
			menu.push({});
			tags=pltags;
			for(var j=0;j<tags.length;j++){
				var reg2 = new RegExp("<"+tags[j]+".*?>(.*?)</"+tags[j]+">","ig");	
				if((t=reg2.exec(ch[1])) != null){
					res=t[1].replace("<![CDATA[","").replace("]]>","");
				}
				else res="";
				menu[i][tags[j]]=trim2(res);
			}
			var subs=xmlTagToChArr(ch[1],"submenu",pltags);
			if(subs.length) menu[i]["submenu"]=subs;
			i++;
		}
		
		
		var style={};
		var regexp = new RegExp("<style>(.*?)</style>","ig");	

		while ((ch=regexp.exec(s)) != null)
		{	
			result = xmlToJSON.parseString(ch[1]);
			style=collect(style,result);			
		}
		console.log(style);
		
		
	} catch (e) {console.log(e);}
	console.log(channels);
	try{
		tags=plgltags;
		s=s.replace(/<channel>.*?<\/channel>/ig,"");
		s=s.replace(/<menu>.*?<\/menu>/ig,"");
		s=s.replace(/<style>.*?<\/style>/ig,"");
		console.log(s);
		for(j=0;j<tags.length;j++){
			var reg2 = new RegExp("<"+tags[j]+".*?>(.*?)</"+tags[j]+">","ig");				
			if((t=reg2.exec(s)) != null){
				console.log(t);
				res=t[1].replace("<![CDATA[","").replace("]]>","");
			}
			else res="";
			output[tags[j]]=res;
		}
	} catch (e) {}
	console.log("parse xml");
	console.log(output);
	if(channels.length) Main.typeSource="xml";
	output["channels"]=channels;
	output["menu"]=menu;
	output["style"]=style;
	return output;
}

img_dir="img";
server2=localServ="obovse.ru";

var xhrl = {},cached={"start":""},prload=false,prloadi=false;nServer=-1;


var tId,tonloaded=false;
(function (){
	var tCount=0;
    tId = setInterval ( function ()  {
    	tCount++;
    	if(tCount>2){
    		var nl=librarys.loaded();
    		if(nl>2) onComplete();
    		else if(nl==2||(nl&&tCount>150)) {
    			statusbar("Error load libs "+librarys.err);
    			if(librarys.force) onComplete();
    			else librarys.force=1;
    		}
    		else statusbar("Loading libs... "+librarys.err);
    	}
       
    },  150 ); 
    function onComplete (){
    	if(tonloaded) return;
    	console.log("ONLOAD tCount "+tCount+" libs"+librarys.loaded());
    	tonloaded=true;
	    clearInterval(tId);
    	if(platform=="no"){
    		statusbar("Loading error. PC web browsers are not supported!");
    		return;
    	}
	    loadinfo("Load js...");
		if(version_local_files>=180502) img_dir="img";
		else img_dir="/img";

		initdiv();
		updateRemote();
		Main.GL["Pw"]=parseInt( Main.GL["Pw"]);
		Main.GL["Ph"]=parseInt( Main.GL["Ph"]);
			
		if(Main.GL['quality']>4) Main.GL['quality']=0;
		if(platform=="sams") loadinfo("_FPINFO_: _FPForResetAppPressButton_ TOOLS");
		else loadinfo("_FPINFO_: _FPForResetAppPressButton_ <span style='background-color:red;font-size:10px;'>&nbsp;&nbsp;&nbsp;</span> _FPMenu_");
		Main.Onload();	
		setInterval("uHelper.create('direct').updateCurl();", 1800000);
	
	    if(typeof jw_plugins!="undefined") jw_plugins();
    }; 
})();

function is_start(url){
	if(gP()==null) return null;
	if(url==null) url=gP().XML_URL;
	if(url=="about:blank") return true;
	return false;
}
function is_audio(url){
	if(select>=0&&typeof curCh()!="undefined") if(curCh("title").indexOf(".mp3")>0) return true;
	if(url.indexOf("mycdn.me/file.go")>0||url.indexOf(".mp3")>0||url.indexOf("/getsong/")>0) return true;
	else return false;
}


function is_vod(url){
	try{
		if(url==null) url=playUrl;
		if(gP("global")["is_iptv"]=="false") return 2;
		if(gP("global")["is_iptv"]=="true"||gP("global")["is_iptv"]>0) return 0;
		if(typeof url == 'undefined') return 1;
		if(url.match(/\/ace\//i)) return 1;
		if(handler=="player") {
			if(getCur()>0&&getTotal()>40&&getTotal()<11*3600) return 1;
		}
		if(url.indexOf("hls/tracks-")>0||url.indexOf(":5555/")>0) return 2;
		else return 0;
	}
	catch(e){
		return 1;
	}
}
function is_img(url){
	try{	
		if(url==null) url=playUrl;
		if(url.match(/\.(jpg|gif|png|jpeg)/i)||url.indexOf("image/")==0) return true;
		else return false;
	}
	catch(e){
		return false;
	}
}
function logtime(mode){
	return;
	if(Main.mac==''||Main.mac==''){
		var d=new Date().getTime(); //1+window.performance.now()
		console.log(d);		
		if(mode==1){
			//$_inner("bstatus",d - a[0]);
			a=[];
		}
		else a.push(d);
	}
}
 
var statusTimer,statusTimer2;

function statusbar(text,mode)
{
	if(typeof text=="undefined") text="";
	console.log("statusbar "+text);
	if(!$_("statbar2")) onfly();
	if((handler=="player"||handler=="qual")&&$_("loading").style.display!="block"&&text!="off") return;
	clearTimeout(statusTimer);	
	var timer=45000;
	if(mode==null) {
		timer=1000;mode="";
	}
	if(text=="off") $_("statbar2").style.display="none";
	else{
		if(mode=="hint"){
			timer=10000;
		}
		else if(mode=="link"){
			if(text.indexOf("curl")==0){
				var curl=parseCURL(text);
				text=curl.url;
				if(curl.method=="POST") text+=" "+curl.body;
			}
			text=text.split("#POST")[0];
			if(text.indexOf("?list=")>0){
				text=unescape(text.split("?list=")[1]);
			}
			text=text.replace(/.box_client=lg.*/,"");
			text=text.replace(/.w_lang=.*/,"");
			text=text.replace(/.*?\/xhr.php.../,"...");
			text="_FPOzhidanie_ "+text;
		}
		else if(mode=="dns"){
			text="_FPOzhidanie_ DNS "+text;
		}
		else if(mode=="translate"){
			timer=60000;
			text="_FPOzhidanie_ "+text;
		}
		else if(mode=="copy"){
			timer=900000;
		}
		console.log(mode+" to "+text+text.length);
		//console.trace();
		if(mode=="fulllink"){
			if(text.lastIndexOf("http")>5){
				var text ="_FPOzhidanie_ "+ "http"+decodeURIComponent(text.split("http")[1]);
			}
			else text="_FPOzhidanie_ "+text;	
		}
		//setTimeout(function(){
		getwh();
		if(booting) $_("statbar2").style.zIndex=3;
		else $_("statbar2").style.zIndex=1;
		//$_("statbar2").style.top=(innerH-20)+"px";
		$_inner("statbar2","<div id='textbar' style='height: 100%;display:inline-block;padding:0px 2px;margin: auto 0px;max-width:300px;overflow:hidden;text-overflow: ellipsis;color:#7D7D7D;background-color:#FAFAFA;'>"+text+"</div>");
		clearTimeout(statusTimer2);
		statusTimer2=setTimeout(function(){
			$_("textbar").style.maxWidth="";
		},2200);
		$_("statbar2").mode=gV(mode);
		$_("statbar2").style.display="block";
		statusTimer=setTimeout('$_("statbar2").style.display="none";',timer);
		//},timer2);
	}
}

function loadxmltv(u,c){
	var x="exec4.remotecurl.ru/curl";
	//x="51.15.17.204/obovse.ru";
	if(u!=null) {
		if(typeof JtvCFxmltv!="undefined") if(typeof JtvCFxmltv[md5(u).substring(0,7)]!="undefined") return; 
		JtvCFxmltv={};
		JtvEFxmltv={};
		JtvIMxmltv={};	
		JtvSRC={};
		var script   = document.createElement('script');
		script.type  = 'text/javascript';
		script.async = true;
		script.src   = "http://"+x+"/epg.php?do=xmltv&cmd=ch&u="+encodeURIComponent(u);
		statusbar(u, "link");
		script.onerror=script.onload =function(){
			console.log("script.onload loadxmltv");
			statusbar("");
			clearTimeout(etst);
			epg_nc(c);
			oInset[insetActive].focused();
		};
		document.getElementsByTagName('head')[0].appendChild(script);
	}
	//if(typeof JtvCFxmltv=="undefined") addscript("http://"+x+"/smarttv/api.php?do=xmltv&cmd=ch&u="+encodeURIComponent("http://epg.it999.ru/edem.xml.gz"));
}

if(platform=="tizen"&&typeof webapis=="undefined"){
	addscript("$WEBAPIS/webapis/webapis.js");
}

var ua_chrome="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/74.0.3729.131 Safari/537.36";


setTimeout(function(){
	if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") {
		uHelper.create("directnoheader").hid().get("file:///sys/class/net/eth0/address").parse=function(s){
			if(gV(s)!=""){
				Main.mac=Main.serial=s.replace(/:/g,"").replace(/(\r|\n)/,"");
				Main.writeFileC("ID",Main.mac);
				Main.writeFile("ID",Main.mac);
				Main.writeFile("IDS", Main.serial);
				Main.writeFileC("IDS", Main.serial);
			}
		}
		if(typeof webOS !="undefined"){
			webOS.service.request("luna://com.webos.service.sm", {
			method: "deviceid/getIDs",
			parameters: { 
				"idType": ["LGUDID"]        
			},
			onSuccess: function (inResponse) {
				if(typeof inResponse.idList[0].idValue!="undefined") {			
					lg_uid=inResponse.idList[0].idValue.split("-")[4].replace(/(\r|\n)/,"");
					console.log("lg_uid="+lg_uid);
				}
			},
			onFailure: function (inError) {
				return;
			}
			});
			
			webOS.service.request("luna://com.webos.service.tv.systemproperty", {
				method: "getSystemInfo",
				parameters: { 
					"keys": ["modelName", "firmwareVersion", "UHD", "sdkVersion"]
				},
				onComplete: function (inResponse) {
					var isSucceeded = inResponse.returnValue;
			 
					if (isSucceeded){
						lg_model=inResponse.modelName;
						lg_v=inResponse.sdkVersion;
						
					} else {		           
						return;
					}
				}
			});	
		}		
	}
},100);



try{
	if(platform!="sams"){
		var el1 = new Image();
		Object.defineProperty(el1, 'id', {
		  get:function() {
			// if(!ttmac) document.location="http://forkplayer.tv/";
		  }
		});
		console.dir(el1);
		setInterval(function() {
		    // if(!ttmac) console.dir(el1);
		}, 1000);
	}
}
catch(e){
	
}

























