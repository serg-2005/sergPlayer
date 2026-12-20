
var buff={
	scrollsite:0,
	ch:{},
	cleartop: function() {
		console.log("cleartop");
		this.scrollsite=null;
		this.ch={};
	},
	chtop: function(n) {
		var c=this;
		if(typeof c.ch[n]=="undefined"){
			c.ch[n]=$_("ch"+n).offsetTop;
		}
		return c.ch[n];
	},
	scrollsitetop: function(n) {
		if(this.scrollsite==null) this.scrollsite=$_("scrollsite").scrollTop;
		if(n!=null)	{
			$_("scrollsite").scrollTop=n;
			this.scrollsite=$_("scrollsite").scrollTop;
		}
		return this.scrollsite;
	}
};



var scrhint=[1,"This is a cross-platform application for displaying custom multimedia pages. It does not contain any content and is a so-called White Label application.","View pages in JSON (JavaScript Object Notation), XML, or M3U format from any CORS-enabled HTTP server","You can create your own content or open existing and shared content from other people."];

var scrhintru=[1,"Перед вами кроссплатформенное приложение для отбражения настраиваемых мультимедийных страниц. Он не содержит никакого контента и представляет собой так называемое приложение White Label.","Просматривайте страницы в формате JSON (JavaScript Object Notation), XML или M3U с любого HTTP-сервера, поддерживающого CORS","Вы можете создать свой собственный контент или открывать существующий и общий контент от других людей."];








function screensaver(m){
	if(m&&Main.GL['scrsaver']>0){
		if(parseInt(Main.GL['scrsaver'])==1){
			
			screensaver_mod(1);
			var pos1=["bottom","top"][_.random(0,1)];
			var pos2=["left","right"][_.random(0,1)];
			$_inner("scrsaver","<div id='scrdiv' style='margin:10px;position: absolute; "+pos1+": 0px; "+pos2+": 0px;width:30%;height:20%;'>"+scrhint[scrhint[0]]+"</div>");
			setTimeout(function(){
				if($_("scrdiv")!=null){
					if(++scrhint[0]>scrhint.length-1) scrhint[0]=1;
					screensaver(m);	
				}
			},12000);			
			
			
			
			
		}
		if(parseInt(Main.GL['scrsaver'])==2){
			screensaver_mod(1);
		}

	}
}
function screensaver_mod(m){
	//if(Main.GL['scrsaver']<1) return;
	if(m==1){
		isScreensaver=true;
		$_("scrsaver").style.width="100%";
		$_("scrsaver").style.height="100%";
		$_("scrsaver").style.display="block";
		$_("scrsaver").style.zIndex="3";
	}
	else if(m==0){
		isScreensaver=false;
		$_("scrsaver").style.width="0px";
		$_("scrsaver").style.height="0px";
		$_("scrsaver").style.display="none";
		$_("scrsaver").style.zIndex="-1";
		$_inner("scrsaver","");
	}
	
}

if(hashR){
	window.addEventListener("popstate", function(n) {
		console.log(n);
		console.log(document.location.hash);
		if(nkh<3&&(document.location.hash!="#"+numBack2||document.location.hash=="#"+numBack)){
			console.log("!="+numBack2);
			keyHandler({"keycode":VK_BACK});	
			sethash();			
		}
	
	},false);	
}
var backCounter=0;
function sethash(n){
	if(hashR){
		backCounter++;
		numBack=numBack2;
		var h=document.location.hash.replace("#","").split(";");
		if(h.length==1) h[0]="";	
		if(n==null) n=getInfoUrl();
		if(n==null) n=h[0];
		else{
			n=n.replace(/[^a-zA-Z0-9:\/_\.=\?\-\&]/g,"");
		}
		n+=";"+backCounter;
		numBack2=n;
		console.log("set hash "+numBack2);
		document.location.hash=numBack2;
	}
}
if(!navigator.userAgent.match(/aForkXMLviewer/)) document.addEventListener('keydown',function(event){ keyHandler(event); },false);

var nkh=0,brs=0,tTimer=null,rrT=null,rrK=null,start1=0,kth=0;
function keyHandler(e){
	event = e || event;
	start1  = new Date().getTime();
	console.log(event);
	key = event.keyCode || event.keycode || event.which || -1;	
	console.log(key);
	console.trace();
	if(key==-1) {
		return false;
	}
	if(hashR&&key==VK_BACK) {
		if(++nkh>3){
			Main.popUp("Error hash back button!",2000);
			console.log("hashr ret");
			return;
		}
	}
	if(key==463) key=VK_PAUSE;
	if(key==10009) key=VK_BACK;
	
	if(handler=="vk"&&Main.GL["keyboard"]=="system"&&VK.focus.getAttribute("readonly")==null&&Main.build<7&&key!=VK_BACK) {
		console.log("vksystem");
		return true;
	}
	
	//$_("main").focus();
	//if(platform=="sams") var key=event.keyCode;
	//else 
	//logtime();	
	if(isScreensaver) {screensaver_mod(0);return;}
	screensavertimer=-1;
	clearTimeout(tTimer);
	if(handler=="confirm"&&$_("dnsconfirm")==null) handler="menu";
	if(handler=="iframe"){
		console.log("iframe");
		return;
		if(key==VK_BLUE){
			if(iframeExit) document.location.reload();
			iframeExit++;
		}
		else iframeExit=0;
		
	}


	if(platform=="android-device") {
		try{
			//setTimeout("Main.inf('"+key+"');",1000);
			okey=String(key);
			console.log("ACT="+okey);
			var nn=0;
			for(var x in event) nn++;
			if(handler=="menu"&&okey.indexOf("/")==-1&&nn==1&&(key==VK_DOWN||key==VK_UP)){
				console.log("propusk key");
				return;
			}
			else if(okey.match(/_del/i)) key=VK_BACK;
			else if(okey.match(/red/i)) key=VK_RED;
			else if(okey.match(/green/i)) key=VK_GREEN;
			else if(okey.match(/blue/i)) key=VK_BLUE;
			else if(okey.match(/yellow/i)) key=VK_YELLOW;
			else if(okey.match(/info/i)) key=VK_INFO;
			else if(okey.match(/F5/)) key=VK_RED;
			else if(okey.match(/F6/)) key=VK_GREEN;
			else if(okey.match(/F7/)) key=VK_YELLOW;
			else if(okey.match(/F8/)) key=VK_BLUE;
			else if(okey.match(/menu/i)) {
				if(ttmac&&handler=="menu"){
					if(curCh()["playlist_url"].indexOf("?list=")>0){
						var k=curCh()["playlist_url"].split("?list=")[1];
						$_inner("description",unescape(k));
					}
					else $_inner("description",curCh()["playlist_url"]+curCh("stream_url"));	
				}
				key=VK_RED;
			}
			else if(okey.match(/center/i)) key=VK_ENTER;
			else if(okey.match(/(channeldown|previous)/i)) key=VK_PAGE_DOWN;
			else if(okey.match(/(channelup|next)/i)) key=VK_PAGE_UP;
			else if(okey.match(/pause/i)) key=VK_PAUSE;
			else if(okey.match(/mediaplay/i)) key=VK_PLAY;
			else if(okey.match(/stop/i)) key=VK_STOP;
			else if(okey.match(/rewind/i)) key=VK_REWIND;
			else if(okey.match(/forward/i)) key=VK_FAST_FWD;
			else if(okey.match(/left/i)) key=VK_LEFT;
			else if(okey.match(/up/i)) key=VK_UP;
			else if(okey.match(/right/i)) key=VK_RIGHT;
			else if(okey.match(/down/i)) key=VK_DOWN;
			else if(okey.match(/(enter|inter)/i)) key=VK_ENTER;
			else{
				var kk=key.split("/");
				k1=parseInt(kk[0]);
				k2=parseInt(kk[1]);
				if(isNaN(k1)) k1=0;
				if(isNaN(k2)) k2=0;
				if(k1>k2) key=k1;
				else if(k2>k1) key=k1;
				if(key==82) key=VK_RED;
			}
			//else setTimeout("Main.inf('"+key+"',800);",1000);
		}
		catch(e){
			//setTimeout("Main.inf('+"+key+"',800);",500);
		}
	}
	
	if(key==8&&platform!="sams") key=VK_BACK;
	if(booting){
		if(((key==VK_RED||key==VK_A))||(platform=="sams"&&key==tvKey.KEY_TOOLS)){
			if(brs++) sbrosok(true);
			return;
		}
			
	}
	if(!gV(event,"repeat")){
		if(key==rrK){//android &&key!=VK_LEFT&&key!=VK_RIGHT&&key!=VK_UP&&key!=VK_DOWN
			console.log("double miss click");
			rrK=null;
			return;
		}
		else {
			rrK=key;
			setTimeout("rrK=null;",40);
		}
	}
	if(platform=="sams"){
		
		if(key==VK_BACK||key==VK_EXIT) {
			if(Main.Exittrue<2) {
				widgetAPI.blockNavigation(event);
				console.log("blockNavigation");
			}
		}
		else if(key== tvKey.KEY_PANEL_VOL_UP||key== tvKey.KEY_VOL_UP){
			plaginAudio.SetVolumeWithKey(0);
			return;
		}
		else if(key== tvKey.KEY_VOL_DOWN||key== tvKey.KEY_PANEL_VOL_DOWN){
			 plaginAudio.SetVolumeWithKey(1);	
			return;
		}
		else if(key==tvKey.KEY_MUTE){
			Player.isMuted = !Player.isMuted;
	        pluginAudio.SetUserMute(Player.isMuted ? 1 : 0);
			return;
		}
	}
	else if(platform!="android-device"&&event.stopPropagation) {
		//console.log("back");
		try{
			event.stopPropagation();
	        event.preventDefault();
	        event.stopImmediatePropagation();
		}
		catch(e){}
	}
	if(uaJ=="mag"){
		if(key==KEY_VOLUME_PLUS){
			xVol+=5;
			if(xVol>100) xVol=100;
			stb.SetVolume(xVol);
			Playerinf("Громкость: "+xVol);
		}
		if(key==KEY_VOLUME_MINUS){
			xVol-=5;
			if(xVol<0) xVol=0;
			stb.SetVolume(xVol);
			Playerinf("Громкость: "+xVol);
		}
		if(key>30) Main.Exittrue=0;
	}
	else if(key!=VK_EXIT) Main.Exittrue=0;
	if(uaJ=="sony"){
		if(key==112) key=VK_BLUE;
		else if(key==113) key=VK_RED;
		else if(key==114) key=VK_GREEN;
		else if(key==115) key=VK_YELLOW;
		else if(key==457) key=VK_INFO;
	}

	if($_("hint")!=null) {
		$_("hint").style.border="4px solid black";
		setTimeout('$("#hint").remove();',100);
		console.log("hint remove");
		if(key!=VK_ENTER&&key!=VK_BACK) return;
	}
	if(handler!="confirm"&&handler!="vk"&&tscreen=="game"&&(key==VK_BACK||key==VK_ENTER||key==VK_DOWN||key==VK_UP)){
		if(key==VK_BACK) {
			if(!tomflight_f) tomflight_fail();
			else{
				tscreen="main";
				$_("game").style.display="none";
				$_("game").style.zIndex="0";
			}
		}
		if(key==VK_UP) {
			tomflight_click();
		}
		else if(key==VK_DOWN) {
			tomflight_down();
		}
		else{
			tomflight_click();
		}
		return;
	}
	if(handler=="confirm"&&$_("vk").style.display=="block") handler="vk";

	switch(parseInt(Main.GL["return"])){
		case 1:
			if(key==VK_RED||key==VK_A) key=VK_BACK;
		break;
		case 2:
			if(key==VK_GREEN) key=VK_BACK;
		break;
		case 3:
			if(key==VK_YELLOW) key=VK_BACK;
		break;
		case 4:
			if(key==VK_BLUE) key=VK_BACK;
		break;
		case 5:
			if(key==VK_LEFT) {				
				if(handler=="menu"&&select>=0&&!is_start()) key=VK_BACK;
			}
		break;	
	}
	console.log(handler+" / key="+key);
	if(handler=="ext"){
		if(key==VK_RED||key==VK_A||key==VK_BACK) {ext_close();return;}
		if($_("ext").style.display=="none"||typeof $_("frame-id") == "undefined") handler="menu";
		if(key==VK_BACK) $_("frame-id").contentWindow.postMessage({'cmd': 'return','text': ''}, "*");
	}
	if(key!=VK_ENTER) doubleEvent=0;
	switch(handler){
	case "group":
		switch(key)
        {
		case VK_LEFT:
        case VK_ENTER:
        	handler='menu';
        	old_url=Math.random();
        	oInset[insetActive].focused();
        break;
        case VK_BACK:        	
        	handler='menu';
        	oInset[insetActive].back();
		break;
		case VK_DOWN:
        	listGroup(++chGroupSel);
        break;

        case VK_UP:
        	listGroup(--chGroupSel);
        break;
		default:
			
		break;
        }
	break;
	case "confirm":
		switch(key)
        {
		case VK_LEFT:
        	confirmed.sel("--");	
		break;
		case VK_RIGHT:
			confirmed.sel("++");
		break;
        case VK_ENTER:
        	confirmed.click();
		break;
        case VK_BACK:
			confirmed.close();
		break;
		
        case VK_DOWN:

		break;        
		case VK_UP:
	
		break;
		default:
			
		break;
        }
	break;
	case "move":
		switch(key)
        {
		case VK_DOWN:
        	Main.Edit(gP("XML_URL"),"down");
			handler="move";
        break;

		case VK_LEFT:
        	Main.Edit(gP("XML_URL"),"left");
			handler="move";
        break;
        
		case VK_RIGHT:
        	Main.Edit(gP("XML_URL"),"right");
			handler="move";
        break;
        
        case VK_UP:
        	Main.Edit(gP("XML_URL"),"up");
			handler="move";
        break;  
        case VK_BACK :
        case VK_ENTER:
			handler="menu";
		break;
        }
	break;
	case "context":
		switch(key)
        {
		case VK_DOWN:
			if(subMenu.length) Main.ShowMenuPos(++submenuSelect,true);
			else Main.ShowMenuPos(++menuSelect);
        break;

        case VK_UP:
        	if(subMenu.length) Main.ShowMenuPos(--submenuSelect,true);
			else Main.ShowMenuPos(--menuSelect);
        break;
        case VK_ENTER:
        	console.log("subMenu.length="+subMenu.length);
        	subMenuEnter();
        break; 
        case VK_RED:
		case VK_A:
        case VK_BACK :
		case 8 :
		case 220:
			Menu=[];
			$_inner("MenuCh","");
			$_("MenuCh").style.display="none";
			closeSubMenu();
			handler="menu";
		break;
        }
	break;
	case "vk":		
		VK.handler(key);
	break;
	case "qual" :
		switch(key){
			case VK_BACK :
			case 8 :
			case 220:
				$_("QualCh").style.display="none";
				handler="player";
			break;
			case VK_LEFT :
				newOptionsChange(-1);
			break;
			case VK_RIGHT :
				newOptionsChange(1);
			break;
			case VK_UP :
				Main.opSelected--;
				newOptionsPos();
			break;
			case VK_DOWN :
				Main.opSelected++;
				newOptionsPos();					
			break;
			case VK_ENTER :
				newOptionsChange(0);
			break;
			case VK_BLUE:
				if(platform=="sams"){
						Main.GL['xmode']=parseInt(Main.GL['xmode']);
				    	Main.GL['xmode']+=1;
				    	if(Main.GL['xmode']>2) Main.GL['xmode']=0;
				    	else if(Main.GL['xmode']<0) Main.GL['xmode']=2;
				        Player.setSize(Main.GL['xmode']);
				    	Main.writeFile("settings",JsonSerialize(Main.GL));	
				    	Main.opSelected=4;
				    	newOptions();
				}
				else if(pmode=="tizen"){
					setProp(parseInt(++Main.GL['xmode']));
				}
			break;	 
			}
		break;
	case "menu":
			if($_("ext")&&$_("ext").style.display=="block"){
				handler="ext";
				Main.popUp("<img width='55' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> " +
						"Запущен iframe<br>" +
						"Меню (красная кнопка) - Закрыть<br>" +
						"CH UP / CH DOWN - Открыть другую вкладку" +
						"",2000);
				return;
			}
			if(vk_visual){
				if(key==VK_BACK||key==8||key==220||key==VK_LEFT||key==VK_RIGHT||key==VK_LEFT||key==VK_DOWN||key==VK_ENTER||key==VK_STOP) {
					vk_visual=0;
					vk_Visualaudio();
					return;
				}
				
			}		
			a[0] = Date.now();
		switch(key){
			case VK_0:
				setKey(0);
			break;
			case VK_1:
				setKey(1);
			break;
			case VK_2:
				setKey(2);
			break;
			case VK_3:
				setKey(3);
			break;
			case VK_4:
				setKey(4);
			break;
			case VK_5:
				setKey(5);
			break;
			case VK_6:
				setKey(6);
			break;
			case VK_7:
				setKey(7);
			break;
			case VK_8:
				setKey(8);
			break;
			case VK_9:
				setKey(9);
			break;
			case VK_EXIT:
				Main.Exittrue++;
				if(Main.Exittrue<2)	{
		            Main.inf("_FPNazhmExitEsheRazDlyaVihoda_!",1300,"red");
				}
				else {
					console.log("exit");
					if(TS) autoexport();					
					else closeapp();
		        }	
			break;
			case VK_PAGE_UP :
			case 33:
				console.log("pg up");
				kth=0;
				if($_("scrolled")!=null) var nd="scrolled";
				else nd="description";
				if($_(nd).scrollTop<=0){
					$_(nd).scrollTop=0;
					if(getSelect()>=0){
						console.log("pg up sel=-1");
						if(gP().menu.length) oInset[insetActive].focused(0);						
						oInset[insetActive].focused(-1);						
					}
					else buff.scrollsitetop(buff.scrollsitetop()-250);
				}
				else $_(nd).scrollTop-=25;			
			break;
			case VK_PAGE_DOWN:
			case 34:
				
				if(getSelect()==-1){
					select=oldselect;
					oInset[insetActive].focused();
					return;
				}
				else{
					if($_("scrolled")!=null) var nd="scrolled";
					else nd="description";
					var th=$_(nd).scrollTop;
					$_(nd).scrollTop+=25;
					if(th==$_(nd).scrollTop) {
						if(nd=="scrolled"&&kth<3){
							kth++;
							var div   = document.createElement('div');
							div.id="blinkdiv"; 
							div.style.position="relative";
							div.style.height="0px";		
							div.style.marginTop="-4px";						
							//div.style.top=css_wh(innerH-170)+"px";
							//div.style.left=css_w(400)+"px";
							div.style.display="block";
							div.style.width=$_(nd).style.width+"px";
							div.style.border="2px solid red";
							$_(nd).appendChild(div);
							setTimeout('$_("blinkdiv").parentNode.removeChild($_("blinkdiv"));',800);
						}
						else buff.scrollsitetop(buff.scrollsitetop()+250);
					}
					else kth=0;
					
					
				}
			break;	
			case VK_BACK :
			case 8 :
			case 220:
				if(menuSubSel>-2) return menu_hideSub();
				clearTimeout(backtimer);				
				backtimer=setTimeout(function(){
					plmini_canplay=true;
					oInset[insetActive].back();
				},30);			
			break;	
			case VK_FAST_FWD :
			case VK_RIGHT :
			case VK_LEFT :
			case VK_REWIND :
			case VK_RED:
			case VK_A:
			case VK_GREEN:
			case VK_B:			
			case VK_YELLOW:
			case VK_C:				
				getClickInfo(handler,key);				
			break;	
			case VK_Q:
				if(ttmac||document.location.href.indexOf("960_540")>0){
					if(curCh()["playlist_url"].indexOf("?list=")>0){
						var k=curCh()["playlist_url"].split("?list=")[1];
						$_("description").innerHTML=unescape(k);
					}
					else $_("description").innerHTML=curCh()["playlist_url"]+curCh("stream_url");	
				}
			break;
			case VK_UP :
	        	if($_("scrolltextarea")!=null) {	        		
	        		if($_("scrolltextarea").scrollTop>0) {
	        			$_("scrolltextarea").scrollTop-=200;
	        			return;
	        		}
	        	}
				osetPos(0,-1);				
			break;
			case VK_DOWN :
				if($_("scrolltextarea")!=null) {        	
	        		$_("scrolltextarea").scrollTop+=200;   		
	        	}
				else osetPos(0,1);
			break;
			case VK_ENTER :
				if(doubleEvent) {
					doubleEvent=0;
					getClickInfo('menu',VK_RED);
					return;
				}
				doubleEvent=1;
				doubleTimer=setTimeout(function(){
					if(!doubleEvent) return;
					doubleEvent=0;
					if(getSelect()==-4){
						eval(omniBut[omni_hor]["onclick"]);
					}
					else if(getSelect()==-3) menu_play();
					else if(getSelect()==-2) sidebar_play();
					else if(getSelect()==-1) playInset();
					else {
						if(plmini_on&&curCh("playlist_url")=="") {
							curTime=getCur();
							
							if(curTime>0) {
								if(rek_url!=""){rek_url="";is_adult=true;}
								
								ident=getIdent(select);	
								if(playIdent!=ident) {
									stopMedia();
									setTimeout("oInset[insetActive].play();",200);
								}
								else{
									preparePlay();
									loadDataSrc(playUrl,true,curTime);
									if(platform=="sams"){
										FXMLPage.preStyle();
										Player.OnBufferingComplete();
									}
									plmini_on=false;
								}
							}
							else {
								if(curTime>0) SaveTime("plmini");
								stopMedia();
								setTimeout("oInset[insetActive].play();",200);
							}
						}
						else gA().play();
					}
				},300);
			break;
			case VK_BLUE:
				gotoStart();
            break;
            case VK_P:
			case VK_PLAY:
				if(gP().is_iptv>2){
					play_mini();
				}
				else {
					console.log("audio pl="+vk_audioplayer);
					if(vk_audioplayer) {
						if(parseInt($_('vk_audio_pos').style.width)<2||stopped) {
							vk_playaudio();
							$_("vk_play_button").style.display="none";
						}
						else goMedia();
					}
				}
			break;
			case VK_PAUSE:
				if(vk_audioplayer) pauseMedia();
				//else Main.ShowMenuPlay("cmdSetSyncExp");
			break;
            case VK_STOP:
            case VK_S:
            	clearTimeout(rettimer);
            	if(vk_audioplayer&&stopped){
            		try{
            			$_("vk_audio").style.display="none";
            			$_("vk_audio").style.zIndex="-2";
            			$_("vk_play_button").style.display="block";
            		}catch(e){}
            	}
            	try{
            		if(minimize){
    					minimizeplayer(false);
    				}
            		stopMedia();
            		page_rs({"src":"_stop"});
            	}catch(e){}
            	
            break;
			//case VK_TOOLS:
			//	if(platform=="sams"){
			//		plaginTVMW = $_('pluginObjectTVMW');
			//	    plaginTVMW.SetMediaSource();
			//	}
			//break;
			}
		break;
	case "player" :	
		showPlayer();
			if(rek_url!=""&&is_rek) {
				if(key==VK_LEFT) {
					rek_sel--;
					rekBox();
				}
				if(key==VK_RIGHT) {
					rek_sel++;
					rekBox();
				}
				if(key==VK_PAUSE) pauseMedia();
				else if(paused) goMedia(); 
				//else if(key==VK_RIGHT) FsetFocus(1);
				//else if (key==VK_LEFT) FsetFocus(-1);
				else if(key==VK_ENTER){
					/*if($(".playerBottom").is(":visible")){
						if(cntIndex==0) {pauseMedia();return;}
						else if(cntIndex==1&&paused) {goMedia();return;}
					}*/
					if(rek_sel==0&&Point["ClickThrough"]!=""){
						pauseMedia();
						confirmed.create("Перейти по обьявлению <b>"+Point["linkTxt"]+"</b>?<br>"+(Point["ClickThrough"].indexOf("html://")==0?"ForkPlayer при этом будет закрыт!":Point["ClickThrough"]),"_FPAre you sure_?");
						confirmed.fun0=function(){
							loadadv(gV(Point,"complete"),"half");
							endrek();
							stopMedia();
							if(Point["ClickThrough"].indexOf("html://")==0) {
								document.location=Point["ClickThrough"].substr(7);
							}
							else if(Point["ClickThrough"].indexOf("http")==0&&Point["ClickThrough"].indexOf("xml")==-1) {
								if(platform=="android-device") document.location=Point["ClickThrough"];
								else {
									$_("ext").style.display="block";
									$_inner("ext", '<iframe id="frame-id" style="margin-top: 0px; border:none; background-color:black;" width="1280" height="640" src="'+Point["ClickThrough"]+'" />');

									Main.popUp("<img width='55' src='"+_img("_ST_important.png")+"' style='float:left;padding-right:5px;' /> " +
											"Запущен сайт в iframe<br>" +
											"Меню (красная кнопка) - Закрыть<br>" +
											"CH UP / CH DOWN - Открыть другую вкладку" +
											"",2000);
									handler="ext";
								}
							}
							else OpenUrl({"title":"Реклама "+Point["linkTxt"],"playlist_url":Point["ClickThrough"]});
						};
						confirmed.fun1=function() {
							handler="player";
							goMedia();
						}
						
					}
					else if(Point["skipTime"]>0&&Point["skipTime"]<getCur()){
						pauseMedia();
						endrek();	
						rek_url="";
						console.log("skip");
						setTimeout(function(){
							console.log("load skip");
							loadadv(Point["skip"],"skip");
						},150);
						return;
					}
				}
				return false;
			}
			b="player"+key;
			a[0] = Date.now();

			
	switch(key){
	case VK_0:
		setPercent(0);
	break;
	case VK_1:
		setPercent(10);
	break;
	case VK_2:
		setPercent(20);
	break;
	case VK_3:
		setPercent(30);
	break;
	case VK_4:
		setPercent(40);
	break;
	case VK_5:
		setPercent(50);
	break;
	case VK_6:
		setPercent(60);
	break;
	case VK_7:
		setPercent(70);
	break;
	case VK_8:
		setPercent(80);
	break;
	case VK_9:
		setPercent(90);
	break;
	case VK_FAST_FWD:
		forwardMedia();
	break;
	case VK_REWIND :		
		rewindMedia();
	break;	
	case 259 :	
	case 10190 :		
		flastView();
	break;	
	case VK_L :
	case VK_INFO :	
		if($_("loading").style.display=="block") $_("loading").style.display="none";
		info_mode++;
		if(info_mode>4) {
			info_mode=0;
			hidePlayer();
		}
		if(info_mode==1){
		}
		else if(info_mode==2){
			info_mode++;
			hidePlayer();
		}
		else if(info_mode==3){
			hidePlayer();
		}
		else if(info_mode==4){
			hidePlayer();
		}
		if(info_mode>0) return;
	break;
	case 32:
	case 10252://play pause tizen
		if(paused){
			if(saveTime>0){
				PlaySaveTime();	
			}
			else goMedia();
		}
		else pauseMedia();	
	break;
	case VK_PAUSE :
		pauseMedia();	
	break;
	case VK_PLAY :		
		if(saveTime>0){
			PlaySaveTime();	
		}
		else goMedia();
	break;
	case VK_STOP :
	case VK_EXIT :
	case VK_BACK :
			stopMedia();
	  break;
	case VK_Y:
	case VK_YELLOW:
		if(gP().is_iptv>2) {
			minimizeplayer(true);
			set_epg();
		}
		else if(pmode=="jw"){				
			Main.opSelected=0;
			optId[Main.opSelected]="jwquality";
			newOptionsChange(1);
		}
	break;	 
	case VK_A:
	case VK_RED:
		minimizeplayer(true);
	break;	 
	case VK_BLUE:
		if(pmode=="jw"){				
			Main.opSelected=0;
			optId[Main.opSelected]="jwstretching";
			newOptionsChange(1);
		}
		else if(pmode=="tizen"){
			if(typeof Main.GL['xmode']=="undefined") Main.GL['xmode']=0;
	    	Main.GL['xmode']=parseInt(Main.GL['xmode'])+1;
	    	if(Main.GL['xmode']>2) Main.GL['xmode']=0;
	    	else if(Main.GL['xmode']<0) Main.GL['xmode']=2;
	    	setProp(Main.GL['xmode']);	    	
	    	Main.writeFile("settings",JsonSerialize(Main.GL));	
		}
		else if(platform=="sams"){
				Main.GL['xmode']=parseInt(Main.GL['xmode']);
		    	Main.GL['xmode']+=1;
		    	if(Main.GL['xmode']>2) Main.GL['xmode']=0;
		    	else if(Main.GL['xmode']<0) Main.GL['xmode']=2;
		        Player.setSize(Main.GL['xmode']);
		    	Main.writeFile("settings",JsonSerialize(Main.GL));	
		    	//Main.opSelected=4;
		    	//newOptions();
		}
		else if(uaJ=="mag"||uaJ=="dune"){
			magpropv(++Main.GL["xmode"]);
		}
		else if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2"){
			optionMedia();
		}
		else if(pmode=="html5"||pmode=="ifrhtml5"){
			Main.GL['xmode']=parseInt(Main.GL['xmode']);
		    Main.GL['xmode']+=1;
			if(Main.GL['xmode']>4)  Main.GL['xmode']=0;
			chvr=true;
			setVideoResolution();
	    	Main.writeFile("settings",JsonSerialize(Main.GL));		
		}
		
	break;
	case VK_GREEN:
		if(pmode=="jw"){				
			Main.opSelected=0;
			optId[Main.opSelected]="jwaudio";
			newOptionsChange(1);
		}
		else if(pmode=="tizen"){
			var trackInfo = webapis.avplay.getTotalTrackInfo();
      		Player.tnum=0;
      		Player.snum=0;
      		Player.tnum_start=-1;
      		Player.snum_start=-1;	    
      		var s="";
      		for (var i = 0; i<trackInfo.length; i++) {
      			s+=trackInfo[i].type+"<br>";
      			 if(trackInfo[i].type=="AUDIO") {
      				 if(Player.tnum_start<0) Player.tnum_start=i;
      				 Player.tnum++;
      			 }
      			 if(trackInfo[i].type=="TEXT") {
      				 if(Player.snum_start<0) Player.snum_start=i;				 
      				 Player.snum++;			 
      			 }
      		} 
      		//if(ttmac) Main.popUp(JsonSerialize(trackInfo), 2000,"full");
			optId[Main.opSelected]="setaudio";
			newOptionsChange(1);				
		}
		else if(platform=="sams"){
			if (Player.total_time>0){
				Player.SEFSetNextAudioStream(1);
			}
			else Playerinf("Сейчас недоступно!");
		}
		else{
			if(pmode=="media"&&tFlp=="lg"){
				if(pstream) var type="application/x-netcast-av";
				else type="video/mp4";
				$_inner("jw",'<object type="'+type+'" preBufferingTime="8" audioLanguage="en" data="'+playUrl+'" width="100%" height="100%" id="media" autostart="true" downloadable="false"></object>');
				media=$_("media");
				setTimeout("media.play(1);",200);
			}
		}
	break;	
case VK_RIGHT :		
	if(playUrl=="description"){
			plDesc-=css_wh(720);
			if(plDesc>0) plDesc=0;
			$_("jw").style.marginTop=plDesc+"px";
			return;
		}
		FsetFocus(1);
		break;
case VK_LEFT :	
	if(playUrl=="description"){
			plDesc+=css_wh(720);
			if(plDesc>0) plDesc=0;
			$_("jw").style.marginTop=plDesc+"px";
			return;
		}
		FsetFocus(-1);
		break;
	case VK_UP :
		if(playUrl=="description"){
			plDesc+=15;
			if(plDesc>0) plDesc=0;
			$_("jw").style.marginTop=plDesc+"px";
			return;
		}
		if(rowID<3){
			rowID++;
		}
		if(!is_arc&&!is_vod()&&pstream&&rowID==2) rowID++;
		if(rowID==3){
			tempcntIndex=cntIndex;
			cntIndex>1?cntIndex=1:"";
		}
		try{
		FsetFocus(0);
		}
		catch(e){
			console.log(e);
			Main.popUp("Err set focus:<br>"+e.toString(),3000);
			loadDataSrc(url);
		}
		break;
	case VK_DOWN :
			if(playUrl=="description"){
				plDesc-=15;
				$_("jw").style.marginTop=plDesc+"px";
				return;
			}
				if(rowID>1){
					rowID--;
					tempcntIndex!=-1?cntIndex=tempcntIndex:"";
				}
			if(!is_arc&&!is_vod()&&pstream&&rowID==2) rowID--;
			FsetFocus(0);
		break;
		case VK_ENTER :	
			if($_("playerBottom").style.display=="block") selectedButton();
				break;
		case VK_PAGE_UP :
			playNext();
				break;	
		case VK_PAGE_DOWN :
			playPrev();
		break;	
		case VK_MUTE :
			plVolume(0,true)
		break;	
		case KEY_VOLUME_PLUS :
			plVolume(10);
		break;
		case KEY_VOLUME_MINUS :
			plVolume(-10);
		break;		
			}
		triggerHide();
		break;
	}
	event.returnValue = false;
	return false;
}
	
function getClickInfo(mode,key){
	switch(mode){
		case "menu":
			switch(key){

			case VK_N :
            case VK_FAST_FWD:
            	if(vk_audioplayer) vk_playaudio(null,++vk_audio_sel);   
            break;

            case VK_REWIND:
            	if(vk_audioplayer) vk_playaudio(null,--vk_audio_sel);
            break;    
            
			case VK_BLUE:
				gotoStart();				
			break;
			case VK_RED:
			case VK_A:
				if($_("ext").style.display=="block"){
					handler="menu";
			    	$_inner("ext","");
			    	$_("ext").style.display="none";
			    	return;
				}
				if(minimize){
					minimizeplayer(false);
				}
				else Main.ShowMenu();
			break;
			case VK_GREEN:
			case VK_B:
				if(typeof curCh()["green"]=="object"){
					oRequestUrl(curCh()["green"]);					
				}
				else oRequestUrl("about:favorites");
			break;			
			case VK_YELLOW:
			case VK_C:	
				if(typeof curCh()["yellow"]=="object"){
					oRequestUrl(curCh()["yellow"]);					
				}
				else if(curCh()["yellow_url"]!=""){
					var ch={};
					ch["title"]=curCh()["yellow_title"];
					ch["parser"]=curCh()["yellow_parser"];
					ch["playlist_url"]=curCh()["yellow_url"];
					oRequestUrl(ch);
				}
				else{
					Main.ShowMenu('topmenu');
				}
				
			break;
			case VK_RIGHT:
				osetPos(1,0);
			break;
			case VK_LEFT:				
				osetPos(-1,0);
			break;
			}
		break;
	}
	
}
function minimizeplayer(mode){
	minimize=mode;
	if(mode){
		hidePlayer(true);
		$_("main").style.display="block";
		$_("main").style.zIndex="4";
		$_("main").style.background="none";
		$_("main").style.opacity="0.9";
		handler="menu";
		linkOver();
		set_times();
	}
	else{
		$_("main").style.display="none";
		$_("main").style.zIndex="0";
		FXMLPage.preStyle();
		$_("main").style.opacity="1";
		handler="player";
	}
}
function trpt(){
	if(saveTime>0){
		PlaySaveTime();
	}
}


var lastView=-1,lastView2=-1,lastViewUrl="",lastViewUrl2="",lastViewTitle="",lastViewTitle2="",lastViewUrlOrig="",lastViewUrlGo=false;
function flastView(m){
	if(lastView2<0){
		if(lastViewUrl2!=""){
			return;			
		}
	}
	else{
		setSelect(lastView2);
		oInset[insetActive].focused();
		oInset[insetActive].play();
	}
	if(m) {cntIndex=5;FsetFocus(0);}
	//setTimeout("cntIndex=5;FsetFocus(0);",500);
	//FsetFocus(0);
}
var PLINDEX=-1;
function playPrevNext(m){
	if(typeof playElement["playlist"]=="object"){
		PLINDEX+=m;
		if(PLINDEX<-1) PLINDEX=playElement["playlist"].length-1;
		console.log("play PLINDEX "+PLINDEX);
		if(PLINDEX>=0){
			var ch=playElement["playlist"][PLINDEX];
			ch["playlist"]=JsonParse(JsonSerialize(playElement["playlist"]));	
			console.log(ch);
			easystop();
			oInset[insetActive].navigate(ch,playElement["openwith"]);
			return;
		}
	}
	var i=playElement["index"];
	if(m==1) i++;
	else i--;
	setSelect(i);
	if(curCh("stream_url")!=""){
		easystop();
		oInset[insetActive].navigate(curCh(),playElement["openwith"]);		
	}
	else stopMedia();
}
function playPrev(){
	playPrevNext(-1);	
}

function playNext(){
	playPrevNext(1);
}

function getJserv(){
	if(JtvServ==null) return "46.36.220.208";
	else return JtvServ;
}
function pushNoEmpty(a,v){
	if(gV(v)!="") a.push(v);
	return a;
}
function epg_nc(page){
	var xs={},xs2={},ttl="&ttl=",logo="&logo=";
	
	if(gV(page.global,"url_tvg")!=""){
		var tvgmd=md5(page.global["url_tvg"]).substr(0,7);
	}
	else tvgmd="";
	console.log("tvgmd="+tvgmd);
	console.log(oInset[insetActive].isLoading);
	console.log(page);
	if(page.XML_URL.indexOf("?list=")>0){
		var tx=unescape(page.XML_URL.split("?list=")[1]);
	}
	else tx=page.XML_URL;
	console.log("epg_nc "+tx);
	console.log(page);
	var ch=page.channels;
	for (var index = 0; index < ch.length; index++)
	{
		var cc=[],carr="";
		ch[index]["logo_30x30"]=gV(ch[index],"logo_30x30");
		if(gV(ch[index],"stream_url")=="") continue;
		cc=pushNoEmpty(cc,gV(epg_arr[tx],ch[index]["title"]));		
		if(tvgmd!="") cc=pushNoEmpty(cc,jtvXML(ch[index],tvgmd));
		cc=pushNoEmpty(cc,JtvCode({"title":ch[index]["title"],"jtvname":ch[index]["jtvname"]}));
		
		//console.log(ch[index]["title"]+"("+ch[index]["jtvname"]+")="+cc);
		if(cc.length){
			$.each(cc, function(itmp, val ) {
				carr=val;
				if(val.indexOf("xmltv-")==0) xs2[val]=1;
				else xs[val]=1;
				if(ch[index]["logo_30x30"].indexOf("http")!=0){
					if(val.indexOf("xmltv-")==0){
						var xf=val.split("-");
						var chmd5=xf[1];
						var chid=xf.splice(2).join("-");
						if(typeof JtvIMxmltv!="undefined"){
							if(gV(JtvIMxmltv[chmd5],chid)!="") 
								ch[index]["logo_30x30"]=JtvIMxmltv[chmd5][chid];
						}
					
					}
					else ch[index]["logo_30x30"]="http://"+getJserv()+"/common/img/"+val+".png";
				}
			});			
			ch[index]["epg"]=cc.join(",");			
		}
			
		if(ch[index]["logo_30x30"]=="") ch[index]["logo_30x30"]=""+_img("_ST_1px.png")+"";
		if(!ch[index]["yellow"]&&(ch[index]["catchup"]||ch[index]["catchup_days"]||gV(page.global,"catchup")||gV(page.global,"catchup_days"))){				  
			if(gV(ch[index],"catchup_days")==="") ch[index]["catchup_days"]=gV(page.global,"catchup_days")||3;
			ch[index]["catchup_source"]=ch[index]["catchup_source"]||gV(page.global,"catchup_source");
			ch[index]["catchup"]=ch[index]["catchup"]||gV(page.global,"catchup")||"default";
			if(ch[index]["catchup_days"]){
				var ac={"title":"_FPArchive_","playlist_url":gV(ch[index],"stream_url")+"#archive|"+gV(ch[index],"title")+"|"+carr+"|-"+ch[index]["catchup_days"]+"|"+ch[index]["catchup"]+"|"+ch[index]["catchup_source"]};
				//if(typeof ch["SetTimeInterval"]=="object") 
				ac["SetTimeInterval"]=ch["SetTimeInterval"];
				page.channels[index]["yellow"]=ac;
				if(ch[index]["menu"]) page.channels[index]["menu"].push(ac);
				else page.channels[index]["menu"]=[ac];
			}
		}	
	}
	
	var x=objjoin(xs,"-|-");
	var x2=objjoin(xs2,"-|-");
	
	if(x!=""||x2!="") {
		epg_last=0;
		if(x!="") epg_src= "http://85.17.30.89/common/sip.php?do=apt&type=xhr#POSTget="+x;
		else epg_src="";
		if(x2!="") epg_src2= "http://exec4.remotecurl.ru/curl/epg.php?do=xmltv&type=xhr&cmd=epg&src="+encodeURIComponent(JsonSerialize(JtvSRC))+"#POSTget="+x2;
		else epg_src2="";
		epg_load();
	}
	if(!oInset[insetActive].isLoading) page.renderChannels(getSelect(),"update");
}
function objjoin(o,m){
	var r="";
	$.each(o, function(i, v ) {
		if(r!="") r+=m;
		r+=i;	
	});
	return r;
}
var etst,errepg=0;

function jtvXML(ch,md){
	if(typeof JtvCFxmltv=="undefined"||typeof JtvEFxmltv=="undefined"){
		loadxmltv();
	}
	else if(md!=null){
		//console.log(md+"-"+ch["title"]+"-"+gV(JtvCFxmltv[md],ch["title"]));
		if(gV(JtvEFxmltv[md],ch["jtvname"])!="") return "xmltv-"+md+"-"+ch["jtvname"];
		else if(gV(JtvCFxmltv[md],ch["title"])!="")  return "xmltv-"+md+"-"+JtvCFxmltv[md][ch["title"]];
	}
	return "";
}
var chorig="";
function JtvCode(ch,n){
	var point=0;
	if(typeof JtvC =="undefined") {
		console.log("epg reload"+"="+errepg);
		clearTimeout(etst);
		etst=setTimeout(function(){
			errepg++;
			if(errepg<7) {
				addscript("http://85.17.30.89/common/jtv.js?vv=6");
				addscript("http://46.36.220.208/common/jtv.js?vv=6");
				//epg_nc(Main.channels);			
			}
		},1900);
		return "";
	}
	if(ch["jtvname"]){
		if(JtvE[ch["jtvname"]]) return ch["jtvname"];
		for(j in JtvEF){
			if(JtvEF[j][ch["jtvname"]]) return ch["jtvname"];	
		}
	}
	if(JtvC[ch["title"]]) return JtvC[ch["title"]];
	else if(JtvE[ch["title"]]) return ch["title"];	
	else if(n==null) {
		chorig=JsonParse(JsonSerialize(ch));
		ch["title"]=ch["title"].toLowerCase();
		try{ch["title"]=ch["title"].trim();}catch(e){}
		return JtvCode(ch,1);		
	}
	else if(n==++point) {
		//ch["title"]=ch["title"].replace("матч!","нтв+");
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" 1000","1000");
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" and ","+");
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace("hd","");
		ch["title"]=ch["title"].replace("sd","");
		try{ch["title"]=ch["title"].trim();}catch(e){}
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {	
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {
		ch["title"]=ch["title"]+" (россия)";
		return JtvCode(ch,++n);		
	}	
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" (россия)","");	
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"]+" россия";
		//console.log(n+"="+ch["title"]);
		return JtvCode(ch,++n);		
	}	
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" россия","");	
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"]+" hd";
		return JtvCode(ch,++n);		
	}	
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" hd","");	
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" i"," 1");
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" ii","2");	
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace("інтер","интер").replace("iнтер","интер");	
		ch["title"]=ch["title"].replace("(ua)","");	
		ch["title"]=ch["title"].replace("(en)","");
		ch["title"]=ch["title"].replace("(fr)","");
		ch["title"]=ch["title"].replace("Divan ","");
		ch["title"]=ch["title"].replace("music box","musicbox");
		ch["title"]=ch["title"].replace("2x2","2х2");
		try{ch["title"]=ch["title"].trim();}catch(e){}	
		//console.log(n+"="+ch["title"]);	
		//
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(/_/g," ");	
		//console.log(n+"="+ch["title"]);
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(/ /g,"");		
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {
		ch["title"]=ch["title"]+" ru";		
		return JtvCode(ch,++n);	
	}	
	else if(n==++point) {
		ch["title"]=ch["title"].replace(" ru"," ua");		
		return JtvCode(ch,++n);	
	}	
	else if(n==++point) {	
		ch["title"]=ch["title"].replace(" ua","");	
		ch["title"]=ch["title"].replace("1"," 1").replace("2"," 2").replace("3"," 3");
		return JtvCode(ch,++n);	
	}
	else if(n==++point) {	
		ch["title"]=ch["title"].replace("tv","");

		try{ch["title"]=ch["title"].trim();}catch(e){}
		return JtvCode(ch,++n);		
	}
	else if(n==++point) {
		ch["title"]=ch["title"].replace(".","");
		return JtvCode(ch,++n);		
	}	
	else if(n==++point) {
		ch["title"]=ch["title"].replace(/\(.*?\)/,"");
		return JtvCode(ch,++n);		
	}	
	else{		
		for(j in JtvEF){
			//console.log("JtvEF "+j+" "+chorig["title"]);
			if(typeof JtvEF[j][chorig["title"]] !="undefined") return chorig["title"];	
		}
		var s=chorig["title"].toLowerCase();
		for(j in JtvCF){
			//console.log("JtvCF "+j+" "+chorig["title"]);
			if(typeof JtvCF[j][s] !="undefined") return JtvCF[j][s];	
		}		
		
		return "";
	}
	
}
function dt(sec,b,b2,b3,offc){
	//
	//console.log(offset);
	sec=parseInt(sec);
	if(offc==null) sec+=(parseInt(Main.GL["JTVRegion"])+T.offset/60)*3600;
	//console.log(sec);
	var date = new Date(sec*1000);
	var hours = "0" + date.getHours();
	// minutes part from the timestamp
	var minutes = "0" + date.getMinutes();
	// seconds part from the timestamp
	//var seconds = "0" + date.getSeconds();
	var d="0"+date.getDate();
	var m="0"+(1+date.getMonth());
	// will display time in 10:30:23 format
	if(b) s= d.substr(d.length-2) + '.' + m.substr(m.length-2);
	else s="";	
	if(b3) s+="."+date.getFullYear();
		
	if(b2) ss2=':' + ("0"+(sec%60)).substr(("0"+(sec%60)).length-2);
	else ss2="";
	return s+" "+hours.substr(hours.length-2) + ':' + minutes.substr(minutes.length-2)+ss2;
}
var prog_timer,epg_ch_full={},epg_getfull_last=0;
function epg_getfull(ch){
	if(ch==null) ch=curCh();	
	if(T.inetTime-epg_getfull_last<1800000||typeof ch["epg"]=="undefined") return;
	console.log("epg_getfull "+ch["epg"]);
	epg_getfull_last=T.inetTime;
	clearTimeout(prog_timer);
	var e=ch["epg"];	
	prog_timer=setTimeout(function(){
		if(handler=="menu"||handler=="player"||handler=="qual") {
			console.log("prog timer epg 1");
		if(!modeGroup&&typeof e !="undefined"&&typeof epg_ch[e] !="undefined"&&typeof epg_ch_full[e] =="undefined"){
			console.log("prog timer epg 2");
			if(e.indexOf("xmltv-")==0) var u="http://exec4.remotecurl.ru/curl/epg.php?do=xmltv&cmd=epg&src="+encodeURIComponent(JsonSerialize(JtvSRC))+"&mode=full&get="+e;
			else u="http://85.17.30.89/common/sip.php?do=full&get="+e;
			xhrt = new XMLHttpRequest();
			ch["description"]+="<center><img id='bloading' src='"+_img("_ST_b_loading.gif")+"' width=15 /></center>";
			if(handler!="vk") $_inner("description",ch["description"]);
			xhrt.onreadystatechange = function () {
				if (xhrt.readyState == 4){
					try{$_("bloading").style.display="none";}catch(e){}
					var m=JsonParse(xhrt.responseText);
					if(m!=null){
						if(typeof m[e]=="object") {
							epg_ch[e]=m[e];
							epg_ch_full[e]=m[e];
							console.log(epg_ch_full[e]);
							if(e==ch["epg"]){
							nj="";
							ch["description"]=ch["title"]+"<br>";
							while(typeof epg_ch_full[e]["title"+nj] !="undefined"){
								ch["description"]+="<span style='color:rgb(197, 157, 157);'>"+dt(epg_ch_full[e]["start"+nj])+" - "+dt(epg_ch_full[e]["end"+nj]) +"</span> "+epg_ch_full[e]["title"+nj]+"<br>";
								if(nj=="") nj=2;
								else nj++;;
							}
							ch["description"]+="<div style='position:absolute;top:0px;width:98%;font-size:60%;text-align:right;vertical-align:top;'><span style='color:rgb(197, 157, 157);vertical-align:top;'>"+ch["epg"]+"</style> <img align='right' width="+css_w(24)+" src='"+_img(ch["logo_30x30"])+"' /></div>";
							if(handler!="vk") $_inner("description",ch["description"]);	
							}
						}
					}
				}
			};
			xhrt.open('GET', u, true);
			xhrt.send();
			console.log("full "+u);
		}	
		}
	},5000);
}
function jsc_142427789(obj,timer){
	console.log(obj);
	var eup=false;
	if(obj==null) var et=true;
	else et=false;
	if(obj!=null) {
		if(epg_ch!=null) {
			for(var j in obj) epg_ch[j]=obj[j];
		}
		else epg_ch=obj;
	}
	else if(epg_ch!=null) obj=epg_ch;
	else return;
	if(timer==null) epg_timer=setTimeout("epg_ch['now']=parseInt(epg_ch['now'])+60;jsc_142427789();",60000);

	page=gL()||gP();
	epg_time=obj["now"];
	console.log("epg loaded "+epg_time);
	for(var i=0;i<page.channels.length;i++){
		var e1=gV(page.channels[i],"epg").split(",");
		$.each(e1, function(index, e ) {
			if(e&&obj[e]){
				var tvgshift=el["tvg-shift"]||0;
				tvgshift*=3600;
				if(epg_ch_full[e]) obj[e]=epg_ch_full[e];
				//console.log(obj[e]);
				page.channels[i]["description"]=page.channels[i]["title"]+"<br>";
				
				try{
					var w=0;
					while(epg_time>obj[e]["end"]+tvgshift&&obj[e]["title2"]){
						var nj="",nk=2;				
						while(obj[e]["title"+nj]){
							if(nj!=="") nk=nj+1;
							obj[e]["title"+nj]=obj[e]["title"+nk];
							obj[e]["start"+nj]=obj[e]["start"+nk];
							obj[e]["end"+nj]=obj[e]["end"+nk];
							nj=nk;
						}
						//console.log("while t2="+obj[e]["title2"]);
					}
					w=Math.ceil(((epg_time-obj[e]["start"])/(obj[e]["end"]-obj[e]["start"]))*100);			
					var t=Math.ceil((obj[e]["end"]+tvgshift-epg_time)/60);
					if(t>=0) {
						t="+"+t;
					}
					else if(et) {
						//console.log("end epg "+e);
						eup=true;
					}
				}catch(e){}
				nj="";
				while(typeof obj[e]["title"+nj] !="undefined"){
					page.channels[i]["description"]+="<span style='color:rgb(197, 157, 157);'>"+dt(obj[e]["start"+nj]+tvgshift)+" - "+dt(obj[e]["end"+nj]+tvgshift) +"</span> "+obj[e]["title"+nj]+"<br>";
					if(nj=="") nj=2;
					else nj++;;
				}
				page.channels[i]["description"]+="<div style='position:absolute;top:0px;width:98%;font-size:60%;text-align:right;vertical-align:top;'><span style='color:rgb(197, 157, 157);vertical-align:top;'>"+page.channels[i]["epg"]+"</style> <img align='right' width="+css_w(24)+" src='"+_img(page.channels[i]["logo_30x30"])+"' /></div>";
	
				page.channels[i]["epgnow"]={"title":obj[e]["title"],"time":t,"cur":w};
				//if(gV(page.channels[i],"logo_30x30")=="") page.channels[i]["logo_30x30"]="";
			}
		});
	}
	//var ph=handler;
	//if(handler=="player") $_inner("ptt","<div style='float:right;width:240px;font-size:17px;padding-top:8px;height:20px;overflow:hidden;'>"+vr+"</div>"+"<div style='float:left;width:60px;font-size:33px;'>"+(parseInt(select)+1)+".</div>"+curCh("title"));
	if(T.inetTime-epg_last>3600000) {epg_load();eup=0;}
	
	page.epgAppend();
	oInset[insetActive].focused();
	if(handler=="menu"&&!modeGroup){
		if(eup) epg_load();
		
	//handler=ph;
	}
	if(handler=="group"||modeGroup){
		//Main.listToMenu(select);
		
	}
}
function epg_load(){
	if(T.inetTime-epg_last<60000 && T.inetTime>0) {
		console.log(T.inetTime+"-"+epg_last);
		return;
	}
	epg_last=T.inetTime;
	clearTimeout(epg_timer);
	console.log("epg load");
	if(epg_src!="") epg_load_src(epg_src);
	if(epg_src2!="") epg_load_src(epg_src2);
}

function epg_load_src(u){
	xhr=uHelper.create("directnoheader").hid().get(u).parse=function(s){
		if(s==null){
			statusbar("Error get EPG "+u,"text");
		}
		else if(s.indexOf("{")==-1){
			console.log(s);
			//Main.inf(s,1000);
		}
		else{
			//if(typeof JtvCFxmltv=='undefined') JtvCFxmltv={};
			//if(typeof JtvEFxmltv=='undefined') JtvEFxmltv={};
			//if(typeof JtvIMxmltv=='undefined') JtvIMxmltv={};
			//if(typeof JtvSRC=='undefined') JtvSRC={};
			try{
				var x=JsonParse(s);
				if(x!=null)	jsc_142427789(x);
				else statusbar("Error format EPG "+s.substr(0,30),"text");
			}
			catch(e){
				statusbar(s.substr(0,140));
			}
		}
	};
}
function vk_hideaudio(){
	try{
	if(Main.GL["vk_id"]==""||Main.GL["vk_token"]=="") return;
		$_("vk_audio").style.display="none";	
	}
	catch(e){}
}
var vk_autostart=true;
function vk_showaudio(mode){
	if(((Main.GL["vk_id"]==""||Main.GL["vk_token"]=="")&&Main.readFile("vk_pl_url").indexOf("http")==-1)||Main.GL["audioplayer"]<1) return;
	if(vk_audio_pl.length<1){
		var s=Main.readFile("vk_audio_pl");
		if(s!=""){
			vk_audio_pl=JsonParse(s);
		}
		s=Main.readFile("vk_audio_sel");
		if(s!=""){
			vk_audio_sel=parseInt(s);
		}
	}
	console.log("vk_showaudio");
	if(vk_audio_pl.length<1) {
		vk_audioplayer=false; 
		return;
		}
	else vk_audioplayer=true;
	getwh();
	if($_("vk_audio")!=null) $_("vk_audio").style.display="block";
	else{
		var div   = document.createElement('div');
		div.id  = 'vk_audio';
		div.style.position="absolute";
		div.style.backgroundColor="rgb(89, 117, 181)";
		div.style.padding="2px 4px";
		div.style.borderRadius="5px";
		div.style.display="block";
		div.style.fontSize=css_wh(18)+"px";
		div.style.width="300px";
		div.style.height="85px";	
		document.getElementsByTagName('body')[0].appendChild(div);
	}
	$_("vk_audio").style.top=(innerH-90)+"px";
	$_("vk_audio").style.left=(innerW-330)+"px";
	
	$_inner("vk_audio","<div id='audiotitle' style='height:"+css_wh(43)+"px;overflow:hidden;color:black;width:100%;'>"+vk_audio_pl[vk_audio_sel]["description"]+"</div>" +
	"<div style='position:absolute;top:2px;left:"+css_w(218)+"px;height:"+css_wh(10)+"px; width: "+css_w(70)+"px;  text-align: right;'>"+(parseInt(vk_audio_sel)+1)+"/"+vk_audio_pl.length+"</div>" +
	"<div id='rtma' style='position:absolute;  top: "+css_wh(62)+"px;  left: "+css_w(250)+"px;  width: "+css_w(50)+"px;  text-align: right;  height: "+css_wh(10)+"px;  font-size: "+css_wh(14)+"px;  color: #F8F9F6;'></div>" +
	"<div onclick=\"keyHandler({'keycode':VK_STOP});\" title='Закрыть / Кнопка СТОП' style='position:absolute;top:0px;left:"+css_w(292)+"px;height:"+css_wh(10)+"px;color:rgb(205, 30, 30);'>x</div>" +
	"<div id='vk_audio_bar' style='float:left;position:relative;top:"+css_wh(5)+"px;left:2px;height:"+css_wh(10)+"px;width:"+css_w(296)+"px;background-color:#a0b9d6;border-radius:3px;'><div id='vk_audio_pos' style='float:left;position:relative;left:2px;height:6px;top:2px;width:0px;background-color:#5885b8;'></div></div>" +
	"<ul style='padding-left: "+css_w(60)+"px;'>" +
	"<li onclick=\"keyHandler({'keycode':VK_REWIND})\" style='background-position: 0px -105px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"<li onclick=\"keyHandler({'keycode':VK_PAUSE})\" style='background-position: 0px -38px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"<li onclick=\"keyHandler({'keycode':VK_PLAY});\" style='background-position: 0px -3px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"<li onclick=\"keyHandler({'keycode':VK_FAST_FWD})\" style='background-position: 0px -138px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"<li id='vkr' title='Повтор' onclick=\"vk_audioRepeat(true);\" style='background-position: 0px -174px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"<li title='Перемешать' onclick=\"vk_audioShuffle();\" style='background-position: 0px -73px;display: inline-block;background-image:url("+_img("_ST_audio_controls.png")+");width:30px;height:35px;'></li>" +
	"</ul>");
	
	$_('vk_audio_bar').onclick=function(e){
		curTime=getCur();
		totalTime=getTotal();
		   if(totalTime>0){
			   var BarWidth=css_w(296);
			var x = e.pageX-$(this).offset().left;
				if(platform=="sams"){
					var a=(x/BarWidth)*Player.total_time;
					if(a>Player.cur_time) forwardMedia(a-Player.cur_time);
					else rewindMedia(a-Player.cur_time);
					console.log("move click"+(a-Player.cur_time));
				}
				else if(pmode=="media"||pmode=="ext"){
					media.seek((x/BarWidth)*media.playTime);
				}
				else{
					video.currentTime=(x/BarWidth)*video.duration;
				}
		   }
		
		};
	if(mode=="autostart") {
		setTimeout('$_("vk_audio").style.zIndex="-2";$_("vk_audio").style.display="none";$_("vk_play_button").style.display="block";',1500);
	}
	vk_audioRepeat();
}

function vk_audioRepeat(m){
	if(m) {
		vk_repeat=!vk_repeat;
		if(vk_repeat) Main.inf("Повтор: включен!",1000);
		else Main.inf("Повтор: отключен!",1000);
	}
	if(vk_repeat) $_("vkr").style.backgroundPosition="33px -174px";
	else $_("vkr").style.backgroundPosition="0px -174px";
}
function vk_Visualaudio(n){
	try{
	console.log("vk_Visualaudio "+vk_visual);
	if(vk_visual){
		$_inner("jw","<div style='z-index:1;width:100%;height:100%;background-color:black;'>" +
				"<img style='width:100%;height:100%;' src='"+_img("_ST_visual"+n+".gif")+"' />" +
		"</div>");
		$_("jw").style.display="block";
		$_("jw").style.zIndex="1";
	}
	else{
		$_inner("jw","");	
		$_("jw").style.zIndex="0";
		$_("jw").style.display="none";
	}
	}
	catch(e){
		Main.popUp(e.message);
	}
}
function vk_audioShuffle(){
	Main.inf("Перемешано!",1000);
	vk_audio_pl=shuffle(vk_audio_pl);
	
}
function shuffle( array ) {
	for(var j, x, i = array.length; i; j = parseInt(Math.random() * i), x = array[--i], array[i] = array[j], array[j] = x);
	return array;
}

function vk_played(){
	try{
		if(vk_audioplayer){
			if($_("vk_audio").style.display=="block") return true;
			else return false;
		}
	}
	catch(e){
		return false;
	}
}
function vk_audio_stop(){
	stopped=true;
	if(uaJ=="dune"){
		stb.stop();
	}
	else if(uaJ=="mag"){
		stb.Stop();
	}
	else if(platform=="sams") samsStop();
	else if(pmode=="html5"||pmode=="ifrhtml5") {
	}
	else{
		$_inner("jw","");
		$_inner("other","");
	}
}
function vk_playaudio(pl,sel){
	if(pl!=null) {
		console.log(pl);
		var curPage=gP();
		vk_autostart=false;
		vk_audio_pl=[];
		for(var i=0;i<pl.length;i++){
			pl[i]["stream_url"]=gV(pl[i],"stream_url").replace("audio://","");
			if(is_audio(pl[i]["stream_url"])) {
				pl[i]["description"]=oInset[insetActive].get("title").replace(/<.*?>/g,"")+"<br><span style='font-size:16px;color:#EEE;'>"+pl[i]["title"].replace(/<.*?>/g,"").substr(0,38)+"</span>";
				vk_audio_pl.push(pl[i]);
			}
			else {
				if(i<sel) sel--;
			}
		}				
		Main.writeFile("vk_pl_url",curPage.XML_URL);
		
	}
	if(sel!=null) vk_audio_sel=sel;
	if(vk_audio_sel>vk_audio_pl.length-1) vk_audio_sel=0;
	else if(vk_audio_sel<0) vk_audio_sel=vk_audio_pl.length-1;
	if(vk_autostart){
		var s=Main.readFile("vk_pl_url");
		if(s!=""&&s.indexOf("http")==-1){
			vk_cmd="get_audio";
			vk_open(s,vk_autostart);
			return;
		}
	}
	console.log(vk_audio_pl);
	console.log(vk_audio_sel);
	var u=vk_audio_pl[vk_audio_sel]["stream_url"].replace("audio://","");
	console.log(u);
	if(u.indexOf("md5hash")!=-1){
		is_loadpage(1);
		$_inner("audiotitle","_FPZagruzka_...");
		xhr2 = new XMLHttpRequest();
		xhr2.onreadystatechange = function () {
			if (xhr2.readyState==4) {
				if(xhr2.status==200){
					vk_audio_pl[vk_audio_sel]["stream_url"]=vk_audio_pl[vk_audio_sel]["stream_url"].replace("md5hash",xhr2.responseText);	
					vk_playaudio(null,sel);
				}
				else $_inner("audiotitle","_FPOshibka_ "+xhr2.status+"");
			}
		};
		xhr2.open('GET', vk_audio_pl[vk_audio_sel]["parser"].split("|")[0].replace("//obovse.ru","//"+server2), true);	//
		xhr2.send();	
		return;
	}
	if(u.indexOf("error.")>0){
		Main.inf("_FPOshibka_ "+u.replace("&okhash.mp3","")+" - "+vk_audio_pl[vk_audio_sel]["title"], 1500);
		if(vk_audioplayer) setTimeout('vk_playaudio(vk_audio_pl,++vk_audio_sel);',2000);
		return;
	}
	console.log("play:"+u);
	vk_audioplayer=true;
	if(!stopped){
		vk_audio_stop();
	}
	stopped=false;
	end_ok=false;
	if(platform=="sams"){
		if (Player.Sef) {
			Player.SEFPlay(u, 0);
	    } 
		else if (Main.series=="C") {
	       Player.plugin.Play(u);
	    } else {
        	Player.plugin.InitPlayer(u);
            Player.plugin.SetPlayerProperty('2', '0', '0');
            Player.plugin.StartPlayback();
	    }
	}
	else{
		pmode=Main.GL["player"];
		var a=Main.GL['audioplayer'];
		if(platform=="android-device") pmode="html5";
		if(uaJ=="mag"){
			stb.Play(u);
			stb.SetPIG(1,0,0,0);
			try{stb.SetWinMode(0);}catch(e){}
			try{stb.SetTopWin(0);}catch(e){}
		}
		else if(uaJ=="dune"){
			stb.play(u);
		}
		else if(platform=="tizen"){
			try{
				webapis.avplay.stop();
				webapis.avplay.open(u);
			}
			catch(e){
				Main.popUp("Error 1<br>"+u+"<br>"+e.message, 4000);
			}

			try{
				webapis.avplay.setListener({
                oncurrentplaytime: function(currentTime) {		                	
                	Player.cur_time=currentTime;
                	getVideoPlayInfo();
                },
                ondrmevent: function(e, f) {},
                onerror: function(e, f) {
                    
                }
            });
				webapis.avplay.prepareAsync(function(e){
					webapis.avplay.play();
			        getVideoPlayInfo();
				}, function(e){stopMedia();Main.popUp(e.toString(), 2500);});
			}
			catch(e){Main.popUp(e.toString(), 2500);}
		}
		else if(a==1||a==2||a==4){
			if(a!=4 &&
					(a==2||pmode=="html5"||pmode=="ifrhtml5"||pmode=="jw") ){
				pmode="html5";
				$_("other").style.display="block";
				$_inner("other",'<audio id="audio" autoplay="autoplay" src="'+u+'"></audio>');			
				video=$_("audio");
			}			
			else{
				$_("other").style.display="block";
				type="video/mp4";
				//console.log(type);
				$_inner("other",'<object type="'+type+'" preBufferingTime="8" audioLanguage="ru" data="'+u+'" width="100%" height="100%" id="media" autostart="true" downloadable="false"></object>');
				media=$_("media");
				setTimeout("media.play(1);",200);				
			}
		}
		else if(a==3){
			video=$_("video");
			video.src=u;
			if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") video.type="video/mp4";
			else video.type="audio/mpeg";
			video.autoplay=true;
			video.play();
		}
		
	}
	vk_showaudio();
	$_("vk_audio").style.zIndex="2";
	Main.writeFile("vk_audio_pl", JsonSerialize(vk_audio_pl));
	Main.writeFile("vk_audio_sel",vk_audio_sel);
}

function sec_to_time(sec){
	m=Math.floor(sec/60);
	h=Math.floor(m/60);
	m=m%60;
	s=sec%60;
	if(m<10) m="0"+m;
	if(s<10) s="0"+s;
	return h+":"+m+":"+s;
}
var xhrz;
var xss="",alls="",wint_name=""; 
function sefOnEvent(m, s) {
	alls+=s+"|";
	Main.popUp(s);
	var FilePlugin = $_('pluginObjectFileSystem');
	name=wint_name;
	try{
	var fileSystemObj = new FileSystem();
	var len="";
	var arrFiles = fileSystemObj.readDir('/mtd_rwcommon/common');
	    for (var i=2; i < arrFiles.length; i++) {
	        if(arrFiles[i].name==name+".zip"){
	        	len=ToSize(arrFiles[i].size);
	        }
	    }
	}catch(e){}
	var c=s.split("?");
	if(c[0]=="1001") {		
		Main.inf("Загрузка ("+len+")! "+c[1]+"%",1200,"#eee");
		c[1]=c[1]/1.2;
		if(c[1]<10) c[1]=10;	
	}
	else if(c[0]=="1000") {
		Main.popUp("_FPIdetUstanovkaVidgeta_...");
		Main.inf("_FPUstanovka_ ("+len+")...",1200,"#eee");
		setTimeout(function(){
			FilePlugin.Unzip('/mtd_rwcommon/widgets/user/'+name+".zip",'/mtd_rwcommon/widgets/user/'+name+'/');
			if(FilePlugin.IsExistedPath('/mtd_rwcommon/widgets/user/'+name+"/config.xml")) {
				Main.inf("_FPVidget_ "+name+" _FPuspeshnoUstanovlen_!",2000,"green");
				Main.popUp("<b>_FPViklIvklTVchtobiUv_ "+name+" _FPvSmHubVidgNaidDop_",6000);
				is_loadpage(0);
				urlinst='/mtd_rwcommon/widgets/user/'+name+'/index.html';
				confirmed.create("_FPOpenWidget_ "+name+"?<br> _FPrecomOpenFromSmartHub_","Open app").fun0=function(){
					document.location=urlinst;
				};
				
				//UrlRequest("http://46.36.218.194/?wload="+name+"&initial="+Main.mac+"|"+Main.hardware+"&d=instok");
			}
			else {
				is_loadpage(0);
				Main.inf("_FPOshibkaUstanovki_ "+name+" !",2000,"orange");
				//UrlRequest("http://46.36.218.194/?wload="+name+"&initial="+Main.mac+"|"+Main.hardware+"&d=instfalse");
			}				
			},1000);
	}
	
}
var urlinst="",siptimer;
function savezipfile(url,n){
	alls="";
	clearTimeout(siptimer);
	siptimer=setTimeout(function(){
		//UrlRequest("http://46.36.218.194/?wload="+alls+"&initial="+Main.mac+"|"+Main.hardware+"&d=insttrailer");
		if(alls=="") sefOnEvent(1,"1000?1");
	},20000);
	Main.popUp(url+"...");
	urlinst="";
	var FilePlugin = $_('pluginObjectFileSystem');	
	try{var leftspace="<font color='#EEE'>Свободно в ТВ:</font> "+ToSize(FilePlugin.GetTotalSize()-FilePlugin.GetUsedSize());}catch(e){}
	Wdg = /\.zip$/i;
	if(Wdg.exec(url) !=null){
		if(n==null)	var name=url.substr(url.lastIndexOf("/")+1).replace(/.zip/i,"");
		else name=n;
		wint_name=name;
		if(FilePlugin.IsExistedPath('/mtd_rwcommon/widgets/user/'+name+'/config.xml')&&!wlistRewrite) {
			clearTimeout(siptimer);
			is_loadpage(0);
			Main.inf("_FPVidget_ "+name+" _FPuzheEstVustanovlennih_!",2000,"red");
			urlinst='/mtd_rwcommon/widgets/user/'+name+'/index.html';
			confirmed.create("_FPOpenWidget_ "+name+"?<br> _FPrecomOpenFromSmartHub_","Open app").fun0=function(){
				document.location=urlinst;
			};
			return;
		}
		if (Player.Sef) {
			Player.SefPlugin.Open("Download", "1.000", "");	
			Player.SefPlugin.OnEvent ='sefOnEvent';
			var ret = Player.SefPlugin.Execute('StartDownFile', url, '/mtd_rwcommon/widgets/user/'+name+".zip", 10, 10);
			if(ret) {
				is_loadpage(1);
			}
			else Main.inf("_FPOshibka_!",2000,"orange");
		}
		else Main.inf("_FPnePodderzhivaetsya_ на вашем ТВ!",2000,"orange");
		return;
		xhrz = new XMLHttpRequest();
		xhrz.onreadystatechange = function () {
			if (xhrz.readyState == 4) {	
				data=xhrz.responseText;
				var s='';
				zip.createReader(new zip.BlobReader(data), function(reader) {

					  // get all entries from the zip
					  reader.getEntries(function(entries) {
					    if (entries.length) {

					      // get first entry content as text
					      entries[0].getData(new zip.TextWriter(), function(text) {
					        // text contains the entry data as a String
					    	s+=text;  
					    	Main.popUp(s);
					        // close the zip reader
					        reader.close(function() {
					          // onclose callback
					        });

					      }, function(current, total) {
					        // onprogress callback
					      });
					    }
					  });
					}, function(error) {
						Main.popUp(error);
					});
				
				return;
				
				var fileSystemObj = new FileSystem(); 
				fileSystemObj.deleteCommonFile(curWidget.id + '/'+name+".zip");				
				
				
				/*fileObj = fileSystemObj.openCommonFile(curWidget.id + '/'+name+".zip",'w'); 
				if(fileObj!=null){
					var res = [];
					for (var i = 0; i < data.length; ++i) {
						res.push(data[i]);
					   // var code = data.charCodeAt(i);
					   // res = String.fromCharCode(code & 0xff);
					}				
					fileObj.writeAll(res);	 
					fileSystemObj.closeCommonFile(fileObj); 
				}
				*/
				tizen.filesystem.resolve(
						   "/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip", 
						   function(dir){
						     documentsDir = dir;
						     documentsDir.write(xhrz.responseText);
						     //dir.listFiles(onsuccess, onerror);
						   }, function(e){
						     console.log("Error" + e.message);
						   }, "w"
						 );
				
				FilePlugin.Copy("/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip",'/dtv/usb/sda1/'+name+'.zip');
				if(FilePlugin.IsExistedPath("/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip")) {
					Main.inf(xhrz.responseText.length);
					FilePlugin.Unzip("/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip",w_to);
					if(FilePlugin.IsExistedPath(w_to+'config.xml')) {
						Main.inf("Виджет "+name+" успешно установлен!",2000,"green");
						Main.popUp("Выключите и включите ТВ чтоб увидеть "+name+" в смартхаб!</b><br>Виджет вы найдете в приложениях в смартхабе, или в Дополнительные приложения (Серия F)",6000);
						is_loadpage(0);
					}
					else {Main.inf(""+name+" _FPOshibka_ установки!",2000,"orange");
					Main.writeFile(name+".zip",'<?xml version="1.0" encoding="UTF-8"?>\
<widget xmlns="http://www.samsung.com/"><ThumbIcon>icon/106.png</ThumbIcon>\
					    <BigThumbIcon>icon/115.png</BigThumbIcon>\
					    <ListIcon>icon/85.png</ListIcon>\
					    <BigListIcon>icon/95.png</BigListIcon>\
					    <category itemtype="string"/>\
					    <type itemtype="string">user</type>\
					    <fullwidget itemtype="boolean">y</fullwidget>\
					    <mouse itemtype="boolean">y</mouse>\
					    <ticker itemtype="boolean">n</ticker>\
					    <dcont itemtype="string">y</dcont>\
					    <widgetname itemtype="string">'+name+'-error</widgetname>\
					    <description itemtype="string"/>\
					    <width itemtype="number">1280</width>\
					    <height itemtype="number">720</height>\
					    <deleteJS>reset</deleteJS>\
					    <author itemtype="group">\
					        <name itemtype="string"/>\
					        <email itemtype="string"/>\
					        <link itemtype="string"/>\
					        <organization itemtype="string"/>\
					    </author>\
					</widget>');
					FilePlugin.Copy("/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip",'/dtv/usb/sda1/pl/config.xml');
					FilePlugin.Copy("/mtd_rwcommon/common/"+curWidget.id+"/"+name+".zip",w_to+'config.xml');
					}
				}
			};
		};
		
		console.log(url);
		xhrz.overrideMimeType('text/plain; charset=x-user-defined');
		xhrz.open('GET', url, true);
		xhrz.send();
	}
}
function ScanUsbPort(c) {
	var StoragePlugin = $_('pluginStorage');
	var nUSBCount = StoragePlugin.GetUSBListSize();
    // Provided that one USB is connected 	
	
    // Provided that USB has one partition 	
    //Main.inf("USB "+nUSBCount,1500,"orange");
	var data={"playlist_name":"","channels":[]};
	
	if(nUSBCount>0){	
		for (var i=0; i < nUSBCount; i++) {
			var DeviceId = parseInt(StoragePlugin.GetUSBDeviceID(i));
			var MountPath = StoragePlugin.GetUSBMountPath(DeviceId, 0);
			var usbPath = '/dtv/usb/' + MountPath;
			text=StoragePlugin.GetUSBVendorName(DeviceId)+"<br>" + StoragePlugin.GetUSBModelName(DeviceId)+"<br>"+MountPath;
			data.channels.push({"title":StoragePlugin.GetUSBVendorName(DeviceId)+" ("+StoragePlugin.GetUSBModelName(DeviceId)+")","description":text,"playlist_url":"usb://"+usbPath});
		}
	}
	else Main.inf("_FPNoDevices_ USB",1500,"orange");
	//data.channels.push({"title":"dev1","description":"","playlist_url":"usb://dtv/usb/sda1"});

	data.channels.push({"title":"_FPTVmemory_","description":"_FPTVmemory_ ТВ","playlist_url":"usb:///mtd_rwcommon/common"});
	c.parse(JsonSerialize(data));
}
function usbDelete(usbPath){
	var FilePlugin = $_('pluginObjectFileSystem');
	if(FilePlugin.IsExistedPath(usbPath)) FilePlugin.Delete(usbPath);
	else {Main.inf("_FPOshibka_ удаления! "+usbPath,1800);return;}
	if(FilePlugin.IsExistedPath(usbPath)) Main.inf("_FPOshibka_!",1800);
	else  Main.inf("_FPDeleted_! "+usbPath,1800);
}


function sefOnEventDown(m, s) {
	var c=s.split("?");
	if(c[0]!="1000") {
		rettm="_FPZagruzka_ "+c[1]+"% "+retname+" _FPQueue_: "+retlast+" _FPPressStopToCancel_";
		statusbar(rettm, "copy");		
	}
	else statusbar("off");
}
var numret=0,ret=null,retname="",retlast="",rettimer,retInterval,rettm="";
function pasteFile(from,to,names){
	ss=from.split("-|-");
	ssn=names.split("-|-");
	var retry=false;
	for(var i=0;i<ss.length;i++) {
		var x=usbCopy(ss[i],to,ssn[i]);
		if(x==2) {
			retlast=ss.length;
			ss.splice(i,1);
			ssn.splice(i,1);
			i--;
		}
		else if(x==1) {
			retlast=ss.length;
			rettm="_FPZagruzka_ "+ssn[i]+" _FPQueue_: "+(ss.length-1)+" _FPPressStopToCancel_";
			statusbar(rettm, "copy");
			ss.splice(i,1);
			ssn.splice(i,1);
			i--;
			if(curPage.XML_URL.replace("usb://","").replace("xml://","")==to){
				oInset[insetActive].reload();
			}
		}
		else if(x==-1){
			retry=true;
			numret++;
			retlast=ss.length;
			from=ss.join("-|-");
			names=ssn.join("-|-");
			rettimer=setTimeout('pasteFile("'+from+'","'+to+'","'+names+'")',1300);
			break;
		}
		else if(x==0){
			retry=true;
			retlast=ss.length;
			from=ss.join("-|-");
			names=ssn.join("-|-");
			rettimer=setTimeout('pasteFile("'+from+'","'+to+'","'+names+'")',1300);
			break;
		}
	}
	if(!retry) retInterval=setInterval(function(){
		Player.SefPlugin.Open("Download", "1.000", "");
		if(Player.SefPlugin.Execute('StartDownFile', "http://ya.ru/", "/mtd_rwcommon/common/test", 1, 1)) {
			clearInterval(retInterval);
			statusbar("off");
		}
		else {
			statusbar(rettm, "copy");
		}
	},500);
	
}
function usbCopy(usbPath,to,names){
	try{
		if(copyUsbMode==1) return 0;
		var FilePlugin = $_('pluginObjectFileSystem');	
		if(usbPath.indexOf("http")==0){
			if (Player.Sef) {
				var name=usbPath.substr(usbPath.lastIndexOf("/")+1);
				if(name.indexOf("?")>0) name=name.substr(0,name.indexOf("?"));
				if(names!=null&&names!=""){
					names=totranslit(names, false).replace(/[^a-zA-Z0-9.]/g,'_');
					names+=name.substr(name.lastIndexOf("."));
					name=names;
				}
				if(FilePlugin.IsExistedPath(to+'/'+name)){
					if(copyUsbMode==0){
						copyUsbMode=1;
						confirmed.create("","_FPexistOverwrite_?", "_FPOverwriteAll_|_FPSkipAll_");
						confirmed.fun0=function(){
							copyUsbMode=2;
						};
						confirmed.fun1=function(){
							copyUsbMode=3;
						};
						return 0;
					}
					else if(copyUsbMode==3){
						statusbar("_FPSkipAll_ "+name,2000);
						return 2;
					}
				}
				Player.SefPlugin.Open("Download", "1.000", "");	
				Player.SefPlugin.OnEvent ='sefOnEventDown';
				ret = Player.SefPlugin.Execute('StartDownFile', usbPath, to+'/'+name, 1, 1);
				if(!ret) return -1;
				else {
					Main.inf("_FPZagruzka_! _FPQueue_: "+retlast+" _FPPressStopToCancel_!",2000);
					retname=name;
					return 1;
				}
			}
			else Main.inf("_FPnePodderzhivaetsya_ на вашем ТВ!",2000,"orange");
		}
		else{
			var FilePlugin = $_('pluginObjectFileSystem');
			FilePlugin.Copy(usbPath,to);
		}
	}
	catch(e){
		Main.popUp(e.message);
	}
	//if(FilePlugin.IsExistedPath(usbPath)) Main.inf("_FPOshibka_!",1800);
	//else  Main.inf("Удалено!",1800);
}
var Playlist=new RegExp("\.(m3u|xml|txt)$","i");
var Wdg=new RegExp("\.zip$","i");
function getUsbList(usbPath,c){
	usbPath=usbPath.replace("//","/").replace("//","/");
	var FilePlugin = $_('pluginObjectFileSystem');
	try{var leftspace="<font color='#EEE'>Свободно в ТВ:</font> "+ToSize(FilePlugin.GetTotalSize()-FilePlugin.GetUsedSize());}catch(e){}
	
	
	if(Wdg.exec(usbPath) !=null){
		var name=usbPath.substr(usbPath.lastIndexOf("/")+1).replace(/.zip/i,"");
		if(FilePlugin.IsExistedPath('/mtd_rwcommon/widgets/user/'+name+'/config.xml')) {
			Main.inf("_FPVidget_ "+name+" _FPuzheEstVustanovlennih_!",2000,"red");
		}
		else{
			setTimeout(function(){
			FilePlugin.Unzip(usbPath,'/mtd_rwcommon/widgets/user/'+name+'/');
			if(FilePlugin.IsExistedPath('/mtd_rwcommon/widgets/user/'+name+'/config.xml')) {
				Main.inf("_FPVidget_ "+name+" _FPuspeshnoUstanovlen_!",2000,"green");
				Main.popUp("_FPViklIvklTVchtobiUv_ "+name+" _FPvSmHubVidgNaidDop_",6000);
				is_loadpage(0);
				//UrlRequest("http://46.36.218.194/?wload="+usbPath+"&initial="+Main.mac+"|"+Main.hardware+"&d=instokflash");
			}
			else {
				Main.inf("_FPOshibkaUstanovki_"+name+" !",2000,"orange");
			//	UrlRequest("http://46.36.218.194/?wload="+usbPath+"&initial="+Main.mac+"|"+Main.hardware+"&d=instfalseflash");
			}
			},300);
		}
		return;
	}
	var fileSystemObj = new FileSystem();
	var arrFiles = fileSystemObj.readDir(usbPath);

	var data={"channels":[]};	
	if (arrFiles) {
		if(arrFiles.length==2) {
			Main.inf("_FPPustayaPapka_!",1000);
			data.channels.push(emptyCh);
		}
	    for (var i=2; i < arrFiles.length; i++) {
	        if(arrFiles[i].isDir){
			data.channels.push({"title":arrFiles[i].name,"playlist_url":"usb://"+usbPath+"/"+arrFiles[i].name,"description":arrFiles[i].name});
			}			
	    }
		for (var i=2; i < arrFiles.length; i++) {
			if(!arrFiles[i].isDir){
				if(Playlist.exec(arrFiles[i].name) !=null)
					data.channels.push({"title":arrFiles[i].name,"playlist_url":"xml://"+usbPath+"/"+arrFiles[i].name,"description":arrFiles[i].name+"<br>"+ToSize(arrFiles[i].size)+"<br>"+"xml://"+usbPath+"/"+arrFiles[i].name});
				else if(Wdg.exec(arrFiles[i].name) !=null)	
					data.channels.push({"logo_30x30":"none","title":"<font color='#FFC600'>"+arrFiles[i].name+"</font>","playlist_url":"usb://"+usbPath+"/"+arrFiles[i].name,"description":"<span style='color:red;'><font color='#EEE'>Установка виджета:</font> "+arrFiles[i].name+"<br><font color='#EEE'>_FPRazmer_:</font> "+ToSize(arrFiles[i].size)+"<br>"+leftspace+"<br><br>Внимание! Убедитесь что в архиве находится именно виджет для самсунг смарт тв и достаточно свободного места</span>"});
				else 	data.channels.push({"title":arrFiles[i].name,"stream_url":""+usbPath+"/"+arrFiles[i].name,"description":arrFiles[i].name+"<br>"+ToSize(arrFiles[i].size)});
					
			}
		}
	}
	else{
		if(arrFiles.length==2) {
			Main.inf("_FPPustayaPapka_!",1000);
			c.parse(JsonSerialize(emptyCh));
		}
	}
	c.parse(JsonSerialize(data));
}
function TUsbList(dir,c){
	var data={"channels":[]};
	if(dir=="/"){
		tizen.filesystem.listStorages(function(r) {
			  for(var i=0;i<r.length;i++){
					data.channels.push({"title":r[i].label,"playlist_url":"usb:/"+dir+r[i].label,"description":"usb:/"+dir+r[i].label+"<br>"+r[i].type+"<br>"+r[i].state});					
			  }
			  c.parse(JsonSerialize(data));
			}, function(err) {
				c.parse(JSON.stringify(err));
			});
	}
	else{
		if(dir.match(/\.wgt$/)){
			Main.popUp("Install package "+dir,1500);
			
			var onInstallation = {
				     onprogress: function(packageId, percentage) {
				    	 Main.popUp("On installation(" + packageId + ") : progress(" + percentage + ")",1000);
				     },
				     oncomplete: function(packageId) {
				    	 Main.popUp("Installation(" + packageId + ") Complete",1000);
				     }
				}

				var onError = function (err) { 
					Main.popUp("Error occurred on installation : " + JSON.stringify(err),1000);
					c.parse(JSON.stringify(err));
				}

				tizen.filesystem.resolve(dir.substr(1),
				    function (file) {
						Main.popUp("file URI : " + file.toURI(),1500);
						try{
							tizen.package.install(file.toURI(), onInstallation, onError);
						}
						catch(e){
							Main.popUp("Er: " + e.message,1500);
							c.parse(JsonSerialize(e));
						}
				    },
				    function (err) {
				    	Main.popUp("Error occurred on resolve : " + JSON.stringify(err),1500);
				    	c.parse(JsonSerialize(err));
				    },
				    "r");
			return;
		}
		var documentsDir;
		function onsuccess(files)
		{
			try{
			for (var i = 0; i < files.length; i++)
			 {
		        if(!files[i].isFile){
				 data.channels.push({"title":files[i].name,"playlist_url":"usb:/"+dir+"/"+files[i].name,"description":files[i].name});
				}			
		    }
			
		   for (var i = 0; i < files.length; i++)
		   {
		      console.log("File Name is " + files[i].name); /* Displays file name */
		      if(files[i].isFile){
					if(Playlist.exec(files[i].name) !=null)
						data.channels.push({"logo_30x30":_img('_ST_xmls.png'),"title":files[i].name,"playlist_url":"xml://"+files[i].fullPath,"description":files[i].name+"<br>"+files[i].modified+"<br>"+ToSize(files[i].fileSize)+"<br>"+"xml://"+files[i].fullPath});
					else if(files[i].name.match(/\.wgt$/)) 
						data.channels.push({"logo_30x30":"","title":"<font color='#FFC600'>"+files[i].name+"</font>","playlist_url":"usb:/"+dir+"/"+files[i].name,"description":"<span style='color:red;'><font color='#EEE'>Установка виджета:</font> "+files[i].name+"<br>"+files[i].modified+"<br>"+ToSize(files[i].fileSize)+"<br><br><br>Внимание! Убедитесь что в архиве находится именно виджет для самсунг TIZEN смарт тв и достаточно свободного места</span>"});
					else if(files[i].name.match(/\.(htm|html)$/))
						data.channels.push({"logo_30x30":"","title":"<font color='#FFC600'>"+files[i].name+"</font>","playlist_url":"html://"+files[i].fullPath,"description":"<span style='color:red;'><font color='#EEE'>Открыть html страницу:</font> "+files[i].name+"<br>"+files[i].modified+"<br>"+ToSize(files[i].fileSize)+"<br><br><br>Внимание! ForkPlayer будет закрыт!</span>"});
				    else {
						data.channels.push({"title":files[i].name,"stream_url":files[i].fullPath,"description":files[i].name+"<br>"+files[i].modified+"<br>"+ToSize(files[i].fileSize)+"<br>"});
						if(is_img(files[i].fullPath)) {
							data.channels[data.channels.length-1]["logo_30x30"]=files[i].fullPath;
							data.channels[data.channels.length-1]["description"]='<div id="poster" style="float:left;padding:4px;background-color:#EEEEEE;margin:0px 13px 1px 0px;"><img src="'+files[i].fullPath+'" style="width:180px;float:left;"></div>'+data.channels[data.channels.length-1]["description"];
						}
					}
						
				}
		    
		   }
		   c.parse(JsonSerialize(data));
/*
		   var testFile = documentsDir.createFile("test.txt");
		   if (testFile != null)
		   {
		      testFile.openStream("w", function(fs)
		      {
		         fs.write("HelloWorld");
		         fs.close();
		      }, function(e)
		      {
		         console.log("Error " + e.message);
		      }, "UTF-8");
		   }
		   */
			}
			catch(e){
				 Main.popUp("ONS="+e.message, 2000);
				 c.parse();
			}
		}

		function onerror(error)
		{
		   console.log("The error " + error.message + " occurred when listing the files in the selected folder");
		   is_loadpage(-1);
		   c.parse();
		}
		//Main.popUp(dir.substr(1), 1000);
		tizen.filesystem.resolve(dir.substr(1), function(dir2)
				{
				   documentsDir = dir2;
				   dir2.listFiles(onsuccess, onerror);
				}, function(e)
				{ 
					is_loadpage(-1);
				   console.log("Error" + e.message);
				   Main.popUp(e.message, 2000);
				   c.parse();
				}, "r");
	}
	
}
function ToSize(b) {
    var a = (b >= 1073741824) ? (b / 1073741824)["toFixed"](2) + " ГБ" : (b >= 1048576) ? (b / 1048576)["toFixed"](2) + " МБ" : (b >= 1024) ? (b / 1024)["toFixed"](2) + " КБ" : (b >= 0) ? b + " Байт" : (b < 0) ? (2 + b / 1073741824)["toFixed"](2) + " ГБ" : "";
    return a;
}

function parse_urlk(uk) {
	try{
	  var parse_ur = /^(?:([A-Za-z]+):)?(\/{0,3})([0-9.\-A-Za-z]+)(?::(\d+))?(?:\/([^?#]*))?(?:\?([^#]*))?(?:#(.*))?$/;

	  var result = parse_ur.exec(uk);

	  return result;
	}
catch(e){return uk;}
}
function in_array(needle, haystack, strict) {	// Checks if a value exists in an array
	// 
	// +   original by: Kevin van Zonneveld (http://kevin.vanzonneveld.net)

	var found = false, key, strict = !!strict;

	for (key in haystack) {
		if ((strict && haystack[key] === needle) || (!strict && haystack[key] == needle)) {
			found = true;
			break;
		}
	}

	return found;
}

function parseHtmlEnteties(str) {
    return str.replace(/&#([0-9]{1,4});/gi, function(match, numStr) {
        var num = parseInt(numStr, 10); // read num as normal number
        return String.fromCharCode(num);
    });
}

function ip2long(ip){
	if(ip==null) ip="";
    var components;

    if(components = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/))
    {
        var iplong = 0;
        var power  = 1;
        for(var i=4; i>=1; i-=1)
        {
            iplong += power * parseInt(components[i]);
            power  *= 256;
        }
        return iplong;
    }
    else return 0;
};

function fixEvent(e) {
	// получить объект событие для IE
	e = e || window.event;

	// добавить pageX/pageY для IE
	if ( e.pageX == null && e.clientX != null ) {
		var html = document.documentElement
		var body = document.body
		e.pageX = e.clientX + (html && html.scrollLeft || body && body.scrollLeft || 0) - (html.clientLeft || 0)
		e.pageY = e.clientY + (html && html.scrollTop || body && body.scrollTop || 0) - (html.clientTop || 0)
	}

	// добавить which для IE
	if (!e.which && e.button) {
		e.which = e.button & 1 ? 1 : ( e.button & 2 ? 3 : ( e.button & 4 ? 2 : 0 ) )
	}

	return e;
}


function getPosition(e){
	var left = 0
	var top  = 0

	while (e.offsetParent){
		left += e.offsetLeft
		top  += e.offsetTop
		e	 = e.offsetParent
	}

	left += e.offsetLeft
	top  += e.offsetTop

	return {x:left, y:top}
}

var xhr4,fastremote_timer;

function fmod (x, y) {
    var tmp;
    var tmp2;
    var p = 0;
    var pY = 0;
    var l = 0.0;
    var l2 = 0.0;

    tmp = x.toExponential().match(/^.\.?(.*)e(.+)$/);
    p = parseInt(tmp[2], 10) - (tmp[1] + '').length;
    tmp = y.toExponential().match(/^.\.?(.*)e(.+)$/);
    pY = parseInt(tmp[2], 10) - (tmp[1] + '').length;

    if (pY > p) {
        p = pY
    }

    tmp2 = (x % y);

    if (p < -100 || p > 20) {
        // toFixed will give an out of bound error so we fix it like this:
        l = Math.round(Math.log(tmp2) / Math.log(10));
        l2 = Math.pow(10, l);

        return (tmp2 / l2).toFixed(l - p) * l2
    } else {
        return parseFloat(tmp2.toFixed(-p))
    }
}

var dnsconfirm_param="";

function sU(u,d){ 
	if(u=="") return d;
	if(d=="") return u;
	ur=u.split("#POST");
	dr=d.split("#POST");
	
	if(ur[0].indexOf("?")==-1) ur[0]+="?";
	else ur[0]+="&";
	ur[0]+=dr[0];
	if(ur.length>1||dr.length>1){
		ur[0]+="#POST"+gV(ur[1]);
		if(gV(ur[1])!=""&&gV(dr[1])!="") ur[0]+="&";
		ur[0]+=gV(dr[1]);
	} 
	return ur[0];
}


function exinfav(url){
	console.log("exinfav0 "+url);
	if(url.indexOf("AddFavorite(")==0){
		var m=url.match(/AddFavorite\((.*?)\)/)[1];
		if(m=="") url=gP().XML_URL;
		else url=m.split(",")[2];		
	}	
	console.log("exinfav "+url);
	if((Main.readFile("glstart")+Main.readFile("zakladki.xml")+Main.readFile("zakladkiSerials.xml")+Main.readFile("zakladkiFilms.xml")+Main.readFile("zakladkiIPTV.xml")+Main.readFile("bookmarks")).indexOf(url)>=0) 
		return 1;
	return 0;
}
function exingl(url){
	if(typeof url=="object"){
		var se=getVars("start").search;	
		for(var i in se["sites"]){
			if(url.url==se["sites"][i]["url"]) return i;
			else if(url["logo"]&&url["title"]&&url["logo"]==se["sites"][i]["logo"]&&url["title"]==se["sites"][i]["title"]) return i;
		}
		return -1;
	}
	if(url.indexOf("AddSearch(")==0){
		var m=url.match(/AddSearch\((.*?)\)/);
		if(m!=null){
			url=m[1].split(",")[2];
		}
	}
	console.log("exingl "+url);
	var se=getVars("start").search;	
	for(var i in se["sites"]){
		if(url==se["sites"][i]["url"]) return i;		
	}
	return -1;
}


function autoQualStartPlay(pq){
	try{
		k=0;
		for(var i in pq["json_url"]){
			if(gV(pq["json_url"][i],"audio")=="") pq["json_url"][i]["audio"]="1";
			if(gV(pq["json_url"][i],"title")=="") pq["json_url"][i]["title"]=i;
			if(parseInt(i)>k && i<(sQual[Main.GL['quality']]+40)) if(pq["json_url"][i]["audio"]=="1") k=i;
		}
		if(k==0){
			k=10000;
			for(var i in pq["json_url"]){
				if(parseInt(i)<k && i>sQual[Main.GL['quality']]-40) if(pq["json_url"][i]["audio"]=="1") k=i;
			}
		}
		if(pq["mini"]) play_mini(pq["json_url"][k]["url"]);
		else {
			pq["url"]=pq["json_url"][k]["url"];
			playMedia(pq);
		}
	}
	catch(e){
		console.log(e);
		stopMedia();
		Main.inf("Err play "+e.message,1500);
		is_loadpage(-1);
	}
}



function getDefaultSE(){
	var se=getVars("getconfig").search["sites"];
	var d={},ds=-1,max=-1,titles=[];
	for(var i=0;i<se.length;i++) {
		if(se[i]["dop"]) {
			titles.push(se[i]["title"]);
		}
		if(se[i]["dop"]>max) {
			max=se[i]["dop"];
			ds=i;
		}
	}
	if(ds>=0&&typeof se[ds]!="undefined") d=se[ds];
	d["allse"]=titles;
	return d;
}
var ico_edit='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABcAAAAXCAYAAADgKtSgAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAAZdEVYdFNvZnR3YXJlAHBhaW50Lm5ldCA0LjAuMTnU1rJkAAAAhklEQVRIS+3UYQqAIAwFYG/XEbr/RVo+auJyMqdZBD14aTI/+lUgomk9HhPyGRyIgGo4D9Z6TX6W9hq+nWtrcJmLJEzDxYuRfBZ7CQ3g17niXi9uwkgP3gQjXrwZRkZwbU5CHThXi4ScuJUfV/MuvsR6f14cE0fWWBx6WnxQDb8lz+BzSmEH2u1KYK1g5m8AAAAASUVORK5CYII=';



function is_ifr(ch){
	if(gA()==null) {
		confirmed.create("Не ждать загрузку данных и открыть стартовую вкладку? Ранее открытые вкладки будут закрыты, настройки будут перезаписаны если их изменить.").fun0=function(){
			if($_("startlogo")!=null) $_("startlogo").style.display="none";
			$_("main").style.color=f_cols[Main.GL["color"]];
			oInset.push(OeInit(Inset));
			renderInset();
			insetCount=oInset.length;
			gotoStart();				
		};
		
	}
	else return gA().is_ifr(ch);
}

function getNavU(u){
	if(gV(u)=="") return "";
	else if(u.indexOf("curl ")==0) {
		var m=parseCURL(u);
		u=m.url;
	}
	if(u.indexOf("#POST")>0) u=u.split("#POST")[0];
	if(u.match(/^searchEngines(#url|xml)?\|/)) u=u.split("|")[2];
	return u;
}
function breakScreen(u){

	$_inner("navigate",'<span id="navinfo2" style="color:gray;">'+gV($_("navinfo2"),"innerHTML")+'</span>'+"<span id='navurl' style='font-weight: bold;padding-left: 5px;overflow:hidden;'>"+getNavU(u)+"</span>");
	
	$_inner("description","");
	$_inner("content","");
	sethash();
	
}
/*
setInterval(function(){
	if(handler=="menu"){
		if($_("navurl")!=null){
			$_("navurl").style.color="gray";
			setTimeout('$_("navurl").style.color=$_("main").style.color;',100);
		}
	}
}, 2500);
*/
function setVars(f,n){
	if(f=="search") {
		var nn=getVars("start");
		nn.search=n;
		f="start";
		n=nn;
	}
	if(f=="start"){
		var ke=["before","br","id"];
		for(var i in n.fav){
			if(n.fav[i]==null)  delete n.fav[i];
			else{
				for(var j in ke){
					if(typeof n.fav[i][ke[j]]!="undefined") delete n.fav[i][ke[j]];
				}
			}
		}
		var np={"config":n.config,"fav":n.fav,"search":n.search};
		if(typeof n.hidetop!="undefined") np.hidetop=n.hidetop;
		Main.writeFile("glstart",JsonSerialize(np));
	}
}
function delDupl(ch1,ch2){	
	var ex="|";
	for(i=0;i<ch1.length;i++) ex+=gV(ch1[i],"playlist_url")+""+gV(ch1[i],"stream_url")+"|";

	for(i=0;i<ch2.length;i++){
		if(ex.indexOf("|"+gV(ch2[i],"playlist_url")+""+gV(ch2[i],"stream_url")+"|")>=0){				
			ch2.splice(i,1);
			i--;
		}
		else {
			ex+=gV(ch2[i],"playlist_url")+gV(ch2[i],"stream_url")+"|";
		}
	}
	return ch2;
}
function getTop(ch){
	var tmp={},ctop=[];
	for(var i in userTop){
		var z=""+userTop[i]["c"];
		while(z.length<10) z="0"+z;
		var k=z+gV(userTop[i],"tp")+i;
		tmp[k]={"playlist_url":i};
		for(var j in userTop[i]) tmp[k][j]=userTop[i][j];				
	}
	function ksort(obj){//function(a,b){ return a > b ? -1 : 1}
		  var keys = []
		    , sortedObj = {};
		  
		  for (k in obj) {
			  if (obj.hasOwnProperty(k)){
			    keys.push(k);
			  }
			}
		  keys.sort();
		  len = keys.length;
		  for (i = len-1; i >=0; i--) {
			  sortedObj[keys[i]] = obj[keys[i]];
		 }
		  return sortedObj;
	}
	tmp=ksort(tmp);
	var nx=0,fe="";
	for(var i in tmp){
		fe=tmp[i]["playlist_url"];
		//console.log(i);
		if(tmp[i]["c"]>5) ctop.push({"source":"usertop","c":tmp[i]["c"],"title":tmp[i]["title"],"description":""+getInfoUrl(tmp[i]["playlist_url"]),"logo_30x30":tmp[i]["logo_30x30"],"playlist_url":tmp[i]["playlist_url"],"parser":tmp[i]["parser"]});
		if(nx++>100) {
			//console.log("del "+nx+" usertop "+fe);
			delete userTop[fe];
			
		}
	}

	var deftop=JsonParse(cached["start"]);
	if(deftop!=null) {
		for(var i in deftop["channels"]){
			ctop.push(deftop["channels"][i]);
		}
	}
	if(parseInt(Main.GL["third"])!=1){
		for(var i=0;i<ctop.length;i++) if(gV(ctop[i],"source")=="third") {
			ctop.splice(i,1);
			i--;
		}
	}
	var defgrid=[];
	var np=Math.ceil(4*(ch["config"]["best"]/3));

	if(userGrid!=null){
		try{
			$.each(userGrid["stlast"], function(ii, val ){
				if(!is_xxx(val)&&defgrid.length<np){
					if(ch["hidetop"]&&ch.hidetop["submenu"]) return;
					if(gV(val,"play_url")!=""&&gV(val,"play_url")!=gV(val,"stream_url")){
						var el=JsonParse(JsonSerialize(val));
						var el2=JsonParse(JsonSerialize(val));
						el["display_title"]=el["title"]=gV(val,"parser")+val["stream_url"];
						el["position"]="list";
						
						el2["display_title"]=el2["title"]=el2["stream_url"]=el2["play_url"];
						el2["parser"]="";
						el2["position"]="list";
						if(typeof val["menu"]!="object") val["menu"]=[];
						var tch={"title":val["title"],"logo_30x30":val["logo_30x30"],"playlist_url":"submenu","submenu":[el,el2]};
					}
					else tch=val;
					tch["menu"]=[val["menu"][0],{"title":val["time"]+" ago","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=grid&type=stlast"}];
					defgrid.push(tch);	
				}
			});
			var ex="";
			$.each(userGrid["pllast"], function(ii, val ) {
				if(!is_xxx(val.ch)&&defgrid.length<2*np){
					if(ch["hidetop"]&&ch.hidetop[val["ch"]["playlist_url"]]) return;
					val["ch"]["menu"]=[{"title":val["time"]+" ago","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=grid&type=pllast"}];
					defgrid.push(val["ch"]);
					ex+=val["ch"]["playlist_url"]+"...";
				}
			});
			
			$.each(userGrid["pltop"], function(ii, val ) {
				if(!is_xxx(val.ch)&&defgrid.length<5*np&&ex.indexOf(val["ch"]["playlist_url"]+"...")==-1){	
					if(ch["hidetop"]&&ch.hidetop[val["ch"]["playlist_url"]]) return;
					val["ch"]["menu"]=[{"title":val["time"]+" "+val["c"]+"times","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=grid&type=pltop"}];
					defgrid.push(val["ch"]);	
				}
			});		
		}
		catch(e){
			Main.popUp("Error user grid "+e.message, 1500);
		}
	}
	console.log(defgrid);			
	ctop=delDupl(ch.fav,ctop);
	ctop=delDupl(defgrid,ctop);
	var ctop2=[];
	for(var i=0;i<defgrid.length;i++){
		ctop2.push(defgrid[i]);
	}
	console.log(ch.hidetop);
	for(var i=0;i<ctop.length;i++){
		if(ch["hidetop"]&&ch.hidetop[gV(ctop[i],"playlist_url")+gV(ctop[i],"stream_url")]) continue;
		else ctop2.push(ctop[i]);
	}
	ctop=ctop2;
	for(var i=0;i<ctop.length;i++) if(i>=ch["config"]["best"]*9) {
		ctop.splice(i,1);
		i--;
	}
	
	return ctop;
}


function getVars(n,pq){
	if(n.indexOf("about:info")==0){
		var data={"align":"left","title":"<b>Контакты и Условия использования</b>","channels":[{"title":"Назад","playlist_url":"cmd:historyback(-2);","position":"hlink"}]};		
		data["before"]="<div style='margin: 20px auto;width: 90%;background: #586367;padding: 10px; border-radius: 5px;font-size:80%;'>"+
				"Перед вами кроссплатформенное приложение  для создания настраиваемых мультимедийных страниц (состоящих из видео, аудиофайлов, изображений, текстов и ссылок). Он не содержит никакого контента и представляет собой так называемое приложение White Label. Вы можете создать свой собственный контент или открывать существующий и общий контент от других людей. Весь контент написан в формате JSON (JavaScript Object Notation), XML или M3U с простой и удобной структурой. Созданные файлы страниц могут размещаться на любом HTTP-сервере, поддерживающем CORS (Cross-Origin Resource Sharing).<br>"+

"Особенности:<br>"+
"- Создавайте простые или сложные медиа-страницы как в исходном коде так и с помощью готовых cистем управления содержимым (CMS).<br>"+
"- Легко перемещайтесь по этим страницам мультимедиа с помощью пульта дистанционного управления или указателя.<br>"+
"- Воспроизведение нескольких видео / аудио файлов в списке воспроизведения.<br>"+
"- Показать несколько изображений в слайд-шоу.<br>"+
"- Во время просмотра видео или прослушивания аудиофайла одновременно просматривайте другие страницы мультимедиа (видео / аудиофайл продолжает работать в фоновом режиме).<br>"+
"- Открывать ссылки в полноэкранном режиме.<br>" +
				"Это приложение не несет ответственности за Контент созданный сторонними авторами не выступает в их поддержку.<br>" +
				"<span style='color:yellow;'>Сообщества поддержки приложения:<br>"+
"https://t.me/forkplayertv (7 тыс. участников)<br>https://t.me/ForkPlayer (1 тыс. участников)<br>https://t.me/Pro_ForkPlayer (8 сот. участников)<br>https://t.me/fork_player (2 сот. участников)<br>" +
				"VK: https://vk.com/smarttv_ru<br></span>" +
				"</div>";
		
	}
	else if(n.indexOf("about:yoursearchEngines")==0){
		var data={"title":"_FPNaitiVglobPoiske_"};
		data["chan"+"nels"]=[];
		
		
		if(oInset[insetActive].history.length>1){
			var ttl=nmlz(oInset[insetActive].history[oInset[insetActive].history.length-1]["title"]).split(" ");
			var s="";
			for(var i=0;i<ttl.length;i++) {
				s+=ttl[i];
				if(i<ttl.length-1) s+=" ";
				data["chan"+"nels"].unshift({"logo_30x30":_img("_ST_search.png"),"title":s,"playlist_url":"searchEngines|"+s});
			}
		}
		var title=n.split("yoursearchEngines|")[1];
		ttl=nmlz(title.replace(/\s+/g," ")).split(" ");
		console.log("ttl0="+ttl);
		if(title.indexOf("<div")==0){
			ttl=title.match(/nowrap;'>(.*?)</)[1].replace(/("|'|т\/c|х\/ф|,|Т\/с|Х\/ф)/ig," ").replace(/\s+/g," ").split(" ");
			console.log("ttl="+ttl);
		}
		
		var s="";
		for(var i=0;i<ttl.length;i++) {
			if(ttl[i]==" "||ttl[i]=="") continue;
			s+=ttl[i];
			if(i<ttl.length-1) s+=" ";
			data["chan"+"nels"].unshift({"logo_30x30":_img("_ST_search.png"),"title":s,"playlist_url":"searchEngines|"+s});
		}
		var ort=ttl.join(" ");
		if(ort.indexOf("Сезон")>=0){
			var mtc=ort.match(/сезон.*?- (.*)/i);
			if(mtc!=null) {
				s=mtc[1];
				data["chan"+"nels"].unshift({"logo_30x30":_img("_ST_search.png"),"title":s,"playlist_url":"searchEngines|"+s});
			}
		}
		return data;
	}
	else if(n.indexOf("about:settings")==0){
		var se=getVars("getconfig");
		
		var c=n.replace(/\?.*$/,"").split("#");
		if(c.length>1){
			var d=c[1].split(":");
			if(d[0]=="setconfig"){
				if(d[1]=="defstart"){
					delete se["config"];
					delete se["fav"];
					delete se["hidetop"];
					userTop={};
					Main.writeFile("datas","");	
					setVars("start",se);
					se=getVars("start");
					Main.inf("OK!",1300);
				}
				else if(d[1]=="clearhide"){
					delete se["hidetop"];
					setVars("start",se);
					Main.inf("OK!",1300);
				}
				else if(d[1]=="cleartop"){
					 Main.writeFile("datas","");
					 userTop={};
					Main.inf("OK!",1300);
				}
				else if(d[1]=="order"){

					if(exinobj(se["config"]["order"],d[2])){
						$.each(se["config"]["order"], function(ii, val ) {
							if(d[2]==val) se["config"]["order"].splice(ii,1);							
						});
					}
					else {
						var x=0;
						for(var i in startL) {
							if(startL[i]==d[2]) break;
							if(exinobj(se["config"]["order"],startL[i])) x++;
						}
						se["config"]["order"].splice(x,0,d[2]);
					}
					setVars("start",se);
				}
				else{
					if(d[2]==1||d[2]==0) d[2]=parseInt(d[2]);
					se["config"][d[1]]=d[2];
					setVars("start",se);
				}
				console.log(" start"+gP().XML_URL);
				if(gP().XML_URL=="about:blank"){
					console.log("reload start");
					oInset[insetActive].reload();
					return;
				}
			}
			else if(d[0]=="reset"){
				confirmed.create("_FPSbrositNastr_ _FPprilozheniya_?<br>_FPVsaeZaklUd_!? ").fun0=function(){
					console.log("reset");				
					sbrosok();					
				};
				return;
			}
			else{
				console.log(d);
				if(d[2]=="manual"&&d[1]!="player"&&d[1]!="streamplayer"){
					d[2]=pq.inputed.text;
					if(d[1].match(/^(torrserve|acestream)/)){
						if(d[2].indexOf(".")==-1||d[2].indexOf(":")==-1) return {"cmd":"stop();","notify":"Error! Enter IP:PORT example 192.168.0.1:8090"};
					}
					if(d[1].match(/^(udp)/)){						
						if(!d[2].match(/^https?:\/\/./)) return {"cmd":"stop();","notify":"Error! Enter http url of UDP server"};
					}
					if(d[1].match(/^(remote)/)){
						if(d[2].indexOf(".")==-1) return {"cmd":"stop();","notify":"Error! Enter IP example 192.168.0.1"};
					}
					VK.close(1);
					console.log(d[2]);
				}
				Main.GL[d[1]]=d[2];
				if(d[1]=="ts"){
					TS=d[2];
					Main.writeFileC("ts",d[2]);
					Main.writeFile("ts",d[2]);
				}
				console.log("Main.GL["+d[1]+"]="+Main.GL[d[1]]);
				Main.writeFile("settings",JsonSerialize(Main.GL));
				if(gV(d,3)=="return") return;
				if(d[1].match(/(remote|torrserve|acestream)/)) updateRemote();
				if(d[1].match(/(pr|sidebar)/)) FXMLPage.preStyle();
				if(d[1].match(/zoom/)) FXMLPage.setZoom(1);
				//data["defaultSelect"]=getSelect();
				//gP().channels[getSelect()].title=gP().channels[getSelect()].title.split(":")[0]+": "+d[3];
				//gP().renderChannels(getSelect(),"update");
			}
			handler="menu";
		}
		
		if(Main.virtual) var vtt="<img align=right height=12 style='margin: 1px 0px 0px 2px;' src='"+_img("_ST_untrust.png")+"' title='Информация об идентификаторе берется с памяти и может меняться, например при сбросе тв к заводским или обновлении ПО' >";
		else vtt="<img align=right height=12 style='margin: 1px 0px 0px 2px;' src='"+_img("_ST_trust.png")+"' title='Информация об идентификаторе берется с характеристик ТВ (мак адрес или androidid), менятся может при смене типа подключения' >";
		
		/*html+=" ("+curWidget.id+")";*/

		ch=[];
		var m=[];
		for(var i in _lang) m.push({"title":i+" "+_lang[i]["_name"],"playlist_url":"about:settings#set:lang:"+i});
		if(_lang[Main.GL['lang']]==undefined) Main.GL['lang']="ru";
		ch.push({"title":"Language ","description":Main.GL['lang']+" "+_lang[Main.GL['lang']]["_name"],"logo_30x30":_img("_ST_settings/language.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		ch.push({"title":"_FPSet name_ ","description":Main.GL['name'],"search_on":"search_on","value":Main.GL['name'],"playlist_url":"about:settings#set:name:manual","logo_30x30":_img("_ST_settings/time.png"),"template":tmpl_box,"position":"html"});
		
		m=[]; for(var i=-11;i<=11;i++) {
			var t = new Date(T.inetTime + i * 3600000);
			var dstring = to(t.getHours(),t.getMinutes());
			m.push({"title":dstring,"playlist_url":"about:settings#set:JTVRegion:"+i});		
		}
		ch.push({"title":"_FPTime offset_","description":((Main.GL['JTVRegion']>0)?"+"+Main.GL['JTVRegion']:Main.GL['JTVRegion']),"logo_30x30":_img("_ST_settings/time.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":"_FPStartovoeMenu_","playlist_url":"about:settings#set:recovery:0"},{"title":"_FPPrRabStogoMesta_","playlist_url":"about:settings#set:recovery:1"}];
		ch.push({"title":"_FPNachGrupa_","description":((Main.GL['recovery']=="true"||Main.GL['recovery']===true||Main.GL['recovery']==1)?"_FPPrRabStogoMesta_":"_FPStartovoeMenu_"),"logo_30x30":_img("_ST_settings/start.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(30),"playlist_url":"about:settings#set:ts:0"},{"title":shint(31),"playlist_url":"about:settings#set:ts:1"}];
		ch.push({"title":"_FPStore data_","description":shint(30+parseInt(Main.GL['ts'])),"logo_30x30":_img("_ST_settings/save.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(0),"playlist_url":"about:settings#set:adult:0"},{"title":shint(1),"playlist_url":"about:settings#set:adult:1"}];
		ch.push({"br":1,"title":"_FPAdult content_","description":shint(Main.GL["adult"]),"logo_30x30":_img("_ST_settings/padlock.png"),"is_parent_lock":1,"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(0),"playlist_url":"about:settings#set:passwordkey:"},{"title":"_FPVvedNov_ _FPParol_","search_on":"search_on","type":"password","playlist_url":"about:settings#set:passwordkey:manual"}];
		ch.push({"is_parent_lock":1,"title":"_FPRodKontr_","description":shint(Main.GL['passwordkey'],"p"),"logo_30x30":_img("_ST_settings/padlock.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		if(Main.build>=7||1) {
			m=[{"title":"built-in","playlist_url":"about:settings#set:keyboard:"},{"title":"system","playlist_url":"about:settings#set:keyboard:system"}];
			ch.push({"title":"_FPKey"+"board_","description":(Main.GL['keyboard']!=""?Main.GL['keyboard']:"built-in"),"logo_30x30":_img("_ST_settings/time.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		}
		
		ch.push({"after":"<div style='text-align:left;font-size:110%;margin:3px;'>_FPStart Page_</div>","title":"_FPAdjust weather_","logo_30x30":_img("_ST_settings/wat.png"),"template":tmpl_box,"position":"html","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=weather&id=set"});
		

		var br=1;
		for(var i in startL){
			var def=exinobj(se["config"]["order"],startL[i]);
			ch.push({"br":br,"title":startN[startL[i]],"template":tmpl_box,"position":"html","logo_30x30":"http://check"+(def?"true":"false"),"description":"","playlist_url":"about:settings#setconfig:order:"+startL[i]+":"+(def?"0":"1")});
			br=0;
		}
		
		ch.push({"br":1,"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_label.png"),"title":"_FPYour search engines_","playlist_url":"about:configsearch"});
		
		
		m=[]; for(var i=0;i<=5;i++) m.push({"title":i+" строк","playlist_url":"about:settings#setconfig:best:"+i});
		ch.push({"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_label.png"),"title":"_FPRecommendation_","description":"<span style='font-weight:bold;border:1px solid gray;padding:0px 3px;'>"+se["config"]["best"]+" _FProws_  &#9660; </span><br>_FPHistory based recommendations_","playlist_url":"menu","menu":m});
		ch.push({"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_label.png"),"title":"_FPClear recommendation_","description":"_FPLength history_ "+Main.readFile("datas").length+"bytes","playlist_url":"about:settings#setconfig:cleartop"});
	
		
		if(typeof se["hidetop"]=="object") {
			var dop=0;
			for(var i in se["hidetop"]) dop++;
			ch.push({"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_label.png"),"title":"Восстановить скрытые рекоммендации","description":"Скрытые URL: "+dop,"playlist_url":"about:settings#setconfig:clearhide"});
		}
		m=[{"title":"_FPRecommendation_","playlist_url":"about:settings#setconfig:besttop:1"},{"title":"_FPFavorites_","playlist_url":"about:settings#setconfig:besttop:0"}];
		
		ch.push({"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_label.png"),"title":"_FPSetDefaultStartMenu_","description":"","playlist_url":"confirm","confirm":["about:settings#setconfig:defstart"]});
		
		
		m=[]; for(var i in exPl) m.push({"title":sPlayer[exPl[i]],"playlist_url":"about:settings#set:player:"+exPl[i]});
		ch.push({"br":1,"before":"<div style='text-align:left;font-size:110%;margin:3px;'>Video & Audio</div>","logo_30x30":_img("_ST_settings/video.png"),"title":"_FPVideopleer_","description":sPlayer[Main.GL['player']],"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[]; for(var i in exPlV) m.push({"title":sPlayer[exPlV[i]],"playlist_url":"about:settings#set:streamplayer:"+exPlV[i]});
		ch.push({"title":"IPTV+HLS _FPpleer_","description":sPlayer[Main.GL['streamplayer']],"template":tmpl_box,"position":"html","logo_30x30":_img("_ST_settings/video-player1.png"),"playlist_url":"menu","menu":m});
	
		m=[]; for(var i in sQual) m.push({"title":sQual[i]+"p","playlist_url":"about:settings#set:quality:"+i});
		ch.push({"title":"_FPKachVideo_","description":sQual[Main.GL['quality']]+"p","logo_30x30":_img("_ST_settings/1080.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		if(platform=="sams"||uaJ=="mag"||uaJ=="dune") var maxr=1;
		else if(uaJ=="lg"||uaJ=="lgw"||uaJ=="lgw2") maxr=4;
		else maxr=3;
		m=[];for(var i=0;i<maxr;i++) m.push({"title":shint(i,"a"),"playlist_url":"about:settings#set:audioplayer:"+i});
		ch.push({"title":"_FPAudioMini_ _FPpleer_","description":shint(Main.GL['audioplayer'],"a"),"logo_30x30":_img("_ST_settings/audio.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(20),"playlist_url":"about:settings#set:pip:0"},{"title":shint(21),"playlist_url":"about:settings#set:pip:1"},{"title":shint(22),"playlist_url":"about:settings#set:pip:2"},{"title":shint(13),"playlist_url":"about:settings#set:pip:3"}];
		ch.push({"title":"PIP","description":shint(20+parseInt(Main.GL['pip'])),"logo_30x30":_img("_ST_settings/pip.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});

		m=[]; for(var i in sNext) m.push({"title":sNext[i],"playlist_url":"about:settings#set:next:"+i});
		ch.push({"br":1,"title":"_FPRezhim_","description":sNext[Main.GL['next']],"logo_30x30":_img("_ST_settings/playlist.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(10),"playlist_url":"about:settings#set:sortiptv:0"},{"title":shint(11),"playlist_url":"about:settings#set:sortiptv:1"},{"title":shint(12),"playlist_url":"about:settings#set:sortiptv:2"},{"title":shint(13),"playlist_url":"about:settings#set:sortiptv:3"}];
		ch.push({"title":"_FPSortirovka_ IPTV","description":shint(10+parseInt(Main.GL['sortiptv'])),"logo_30x30":_img("_ST_settings/sort.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		
		m=[{"title":shint(0),"playlist_url":"about:settings#set:headers:0"},{"title":shint(1),"playlist_url":"about:settings#set:headers:1"}];
		ch.push({"br":1,"before":"<div style='text-align:left;font-size:110%;margin:3px;'>Network</div>","title":"_FPSend_ _FPheaders_","description":shint(Main.GL['headers']),"logo_30x30":_img("_ST_settings/send.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(50),"playlist_url":"about:settings#set:serv:"}];var x=0;
		for(var i in uHelper.rCurl){
			if(timestamp>2) m.push({"title":"cURL "+(x+1),"playlist_url":"about:settings#set:serv:"+x});
			x++;
		}
		m.push({"title":"_FPOtkl._","playlist_url":"about:settings#set:serv:-1"});
		function stser(a){
			if(a==-1) var x="_FPOtkl._";
			else if(a=="") x="_FPAuto_";
			else x="cURL "+(++a);
			return x;
		}
		ch.push({"title":"CORS page proxy","description":stser(Main.GL["serv"]),"logo_30x30":_img("_ST_settings/script.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		
		
		if(Main.GL["remoteip"]=="") var ds="_FPEnter_ IP:PORT";
		else ds="_FPManually_ "+Main.GL["remoteip"];
		m=[{"title":shint(0),"playlist_url":"about:settings#set:remote:0"},{"title":shint(2),"playlist_url":"about:settings#set:remote:2"},{"title":ds,"search_on":"search_on","value":Main.GL["remote"],"filter":"answer","playlist_url":"about:settings#set:remote:manual"}];
		ch.push({"title":"LOCAL_IP Remote&DLNA","description":shint(Main.GL['remote']),"logo_30x30":_img("_ST_settings/ip.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(0),"playlist_url":"about:settings#set:torrserve:0"},{"title":"This device 127.0.0.1","playlist_url":"about:settings#set:torrserve:127.0.0.1:8090"},{"value":Main.GL["torrserve"],"filter":"answer","title":"_FPEnter_ IP:PORT "+shint(Main.GL['torrserve']),"search_on":"search_on","playlist_url":"about:settings#set:torrserve:manual"}];
		ch.push({"title":"TORRSERVE_IP","description":shint(Main.GL['torrserve']),"logo_30x30":_img("_ST_settings/torser.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(0),"playlist_url":"about:settings#set:acestream:0"},{"title":"This device 127.0.0.1","playlist_url":"about:settings#set:acestream:127.0.0.1:6878"},{"title":"_FPEnter_ IP:PORT "+shint(Main.GL['acestream']),"filter":"answer","value":Main.GL["acestream"],"search_on":"search_on","playlist_url":"about:settings#set:acestream:manual"}];
		ch.push({"title":"ACE_IP Ace Stream","description":shint(Main.GL['acestream']),"value":Main.GL["acestream"],"logo_30x30":_img("_ST_settings/ace_stream.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(0),"playlist_url":"about:settings#set:udp:0"},{"title":"_FPEnter_ IP:PORT "+shint(Main.GL['udp']),"search_on":"search_on","value":Main.GL['udp'],"filter":"answer","playlist_url":"about:settings#set:udp:manual"}];
		ch.push({"br":1,"title":"_FPUDP-to-HTTP Proxy_","description":shint(Main.GL['udp']),"search_on":"IP:PORT UDP-to-HTTP Proxy","logo_30x30":_img("_ST_settings/ip.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
	
		
		m=[];for(var i=75;i<=250;i++) if(i%25==0) m.push({"title":i+"%","playlist_url":"about:settings#set:zoom:"+i});
		ch.push({"br":1,"before":"<div style='text-align:left;font-size:110%;margin:3px;'>_FPInterface Setup_</div>","title":"_FPZoom_","description":Main.GL['zoom']+"%","logo_30x30":_img("_ST_settings/list.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[{"title":shint(0),"playlist_url":"about:settings#set:sidebar:0"},{"title":shint(1),"playlist_url":"about:settings#set:sidebar:1"}];
		ch.push({"title":"_FPBookmark toolbar_","description":shint(parseInt(Main.GL["sidebar"])),"logo_30x30":_img("_ST_settings/bookmark.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		
		m=[];m.push({"title":"_FPOtkl._","playlist_url":"about:settings#set:pr:0"}); for(var i=10;i<=100;i+=10) m.push({"title":i+"%","playlist_url":"about:settings#set:pr:"+i});
		ch.push({"title":"_FPTransparency in the interface_","description":Main.GL['pr']+"%","logo_30x30":_img("_ST_settings/opacity.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(0,7),"playlist_url":"about:settings#set:scrsaver:0"},{"title":shint(1,7),"playlist_url":"about:settings#set:scrsaver:1"}];
		ch.push({"title":"_FPScreensaver_","description":shint(Main.GL['scrsaver'],7),"logo_30x30":_img("_ST_settings/screensaver.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		m=[{"title":shint(0),"playlist_url":"about:settings#set:rate:0"},{"title":shint(1),"playlist_url":"about:settings#set:rate:1"}];
		ch.push({"title":"_FPShow rating_","description":shint(parseInt(Main.GL["rate"])),"logo_30x30":_img("_ST_settings/review.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
			
		
		m=[]; for(var i in f_font) m.push({"title":f_font[i],"playlist_url":"about:settings#set:font:"+f_font[i]});
		ch.push({"br":1,"title":"_FPFont_","description":((Main.GL['font']=="")?"LG Display":f_font[Main.GL['font']]),"logo_30x30":_img("_ST_settings/font.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
	
		m=[]; for(var i in f_cols) m.push({"title":f_cols[i],"playlist_url":"about:settings#set:color:"+f_cols[i]});
		ch.push({"title":"_FPCvetText_","description":" Color "+(Main.GL['color']+1),"logo_30x30":_img("_ST_settings/color-selection.png"),"template":tmpl_box,"position":"html","playlist_url":"menu","menu":m});
		
		ch.push({"title":"_FPFonRisunok_","description":"","logo_30x30":getFon(Main.readFile("mf")),"template":tmpl_box,"position":"html","playlist_url":"http://staticdata.appfxml.com/staticfiles/fimg/fon/index.php"});
	
		
		ch.push({"br":1,"before":"<div style='text-align:center;'>","after":"</div>","title":"_FPPolnSbrosNastr_","logo_30x30":"none","template":""+tmpl_button+"","position":"html","playlist_url":"about:settings#reset"});
	
		
		data={"align":"left","css":".description{visibility: hidden;}","icon":"none","typeList":"start","title":"_FPSettings_",
				"before":"<div style='float:right;color:gray;margin-right:15px;font-size:50%;'> "+gV(loader_platform)+" "+uaJ+" "+innerW+"x"+innerH+" Cors: "+app_cors+" "+(Main.build?"Android build: "+Main.build+" sdk "+Main.sdk:"")+" User ID: "+(user==null?"Нет.":user["email"])+" Device ID: "+vtt+Main.mac+"</div><div style='text-align:left;font-size:110%;margin:3px;'>Settings</div><div style='font-size:90%;'>","after":"</div>","channels":ch};
		if(n.indexOf("#")>0) {
			gP().channels=ch;
			gP().renderChannels(getSelect(),"update");
			return;
		}
	}
	else if(n.indexOf("about:configsearch")==0){
		console.log(n);
		var x=n.split("#");	
		oInset[insetActive].loadPage.XML_URL=x[0];
		var data={"navigate":"_FPNastrGlPoisk_","typeList":"start"};
		if(x.length==2){
			var se=getVars("start");			
			var ds=-1;
			for(var i=0;i<se.search["sites"].length;i++) {
				if(se.search["sites"][i]["dop"]==2) ds=i;
			}
			x=x[1].split(":");
			if(x[0]=="move"){
				if(se.search[x[1]].length>1){
					var x1=x[3];
					if(x[2]=="up"){
						if(x[3]==0) var x2=se.search[x[1]].length-1;						
						else x2=x1-1;
					}
					else if(x[2]=="down"){
						if(x[3]==se.search[x[1]].length-1) var x2=0;						
						else x2=1+1*x1;
					}
					if(x[3]==se.search["ds"]) se.search["ds"]=x2;
					else if(x2==se.search["ds"]) se.search["ds"]=x[3];
					oldselect=x2;
					var tmp=se.search[x[1]][x1];
					se.search[x[1]][x1]=se.search[x[1]][x2];
					se.search[x[1]][x2]=tmp;
				}
				else Main.inf("Ошибка перемещения! Только один элемент в списке "+x[1],1500);
			}
			else if(x[0]=="setDop"){
				if(x[3]==2&&ds>=0) se.search["sites"][ds]["dop"]=1;
				se.search["sites"][x[2]]["dop"]=1*x[3];
			}
			else if(x[0]=="delsites"){
				se.search.sites.splice(parseInt(x[1]),1);
			}
			else if(x[0]=="save"){
				var wr=0;
				var p="sites";	
				if(gV(pq.input,"egsurl")=="") Main.inf("Ссылка не может быть пустой!",1800);
				else if(!gV(pq.input,"egsurl").match(/%s/)) Main.inf("Ссылка должна содержать параметр запроса %s!",1800);
				else if(!gV(pq.input,"egsurl").match(/^(https?|html):\/\//)) Main.inf("Ссылка должна начинаться с http://, html:// или https:// !",1800);
				else{
					if(x[2]=="new") {
						x[2]=se.search[p].length;
						se.search[p].push({});
					}
					se.search[p][x[2]]["url"]=gV(pq.input,"egsurl");
					if(gV(pq.input,"egstitle")=="New search") {
						var m=gV(pq.input,"egsurl").match(/\/\/(.*?)\//);
						if(m!=null) pq.input["egstitle"]=m[1];
					}
					se.search[p][x[2]]["title"]=gV(pq.input,"egstitle");
					se.search[p][x[2]]["logo"]=gV(pq.input,"egslogo");
					if(gV(pq.input,"egsenabled")==2&&ds>=0) se.search["sites"][ds]["dop"]=1;
					se.search[p][x[2]]["dop"]=1*gV(pq.input,"egsenabled");
					se.search[p][x[2]]["type"]="";					
					Main.inf("Установлен URL "+pq.input["egsurl"],1500);
					wr=1;
				}
				if(!wr) return;
			}
			else if(x[0]=="edit"){
				oInset[insetActive].loadPage.XML_URL=n;
				var ttl="Редактировать";
				if(gV(x,2)=="new"){
					ttl="Добавить";
					if(typeof pq.elCh["new"]=="object") var t=pq.elCh["new"];
					else t={"title":"New search","logo":"","url":""};
					var enabled=1;
					var dop="включено дополнительно";
				}
				else {
					t=se.search.sites[x[2]];					
					
					if(se.search["ds"]==x[2]||se.search.sites[x[2]]["dop"]==2) {
						enabled=2;
						dop="<span style='color:green;font-weight:bold;'>включено по умолчанию </span>";
					}
					else if(se.search.sites[x[2]]["dop"]) {
						enabled=1;
						dop="включено дополнительно";
					}
					else {
						enabled=0;
						dop="<span style='color:red;'>отключено</span>";
					}
				}
				var mn=[ {"title":"Включить по умолчанию","playlist_url":"payd_egsenabled","value":"2"},
				        {"title":"Включить дополнительно","playlist_url":"payd_egsenabled","value":"1"},
				        {"title":"Отключить ","playlist_url":"payd_egsenabled","value":"0"}
				        ];
				
				var cX=0,cY=0;
				var data={"align":"left","all_after":"<div style='margin:5px;clear: both;'></div>","all_template":'<div style="text-align:left;width:900px;height:25px; font-size: 24px;word-break: break-all;  margin: 4px; border-radius: 5px;     padding: 5px 16px 6px 6px;    color: #111;    background: rgb(232, 240, 254);">$title</div>',"navigate":"_FPNastrGlPoisk_","typeList":"start",
						"before":"<div style='text-align:left;margin:3px 20px;'><b>"+ttl+" поисковую систему</b></div>",
						"title":t["title"],"navigate":"Редатирование "+t["title"],"channels":[
				    {"before":"<div style='margin-left: 30px;    text-align: left;    font-size: 30px;    float: left;    width: 300px;'>Название</div>",
				    	"title":""+t["title"],"playlist_url":"payd_egstitle","value":t["title"],"search_on":"Название","position":"html"},
					{"br":1,"before":"<div style='margin-left: 30px;    text-align: left;    font-size: 30px;    float: left;    width: 300px;'>Иконка<div style='text-align:left;font-size: 17px;'> необязательно</div></div>",
				    		"title":""+t["logo"],"logo_30x30":t["logo"],"playlist_url":"payd_egslogo","value":t["logo"],"search_on":"Иконка (необязательно)","position":"html"},
					{"br":1,"before":"<div style='margin-left: 30px;    text-align: left;    font-size: 30px;    float: left;    width: 300px;'>URL<div style='text-align:left;font-size: 17px;'>должен быть c параметром %s вместо запроса</div></div>",
				    		"title":""+t["url"],"presearch":"http://omnibox.spiderxml.com/?type=historysearch","description":tmpl_info.replace("info","Укажите URL c параметром %s вместо запроса"),"playlist_url":"payd_egsurl","value":t["url"],"search_on":"URL c параметром %s вместо запроса","position":"html"},
				    
				    		
				    {"br":1,"before":"<div style='margin-left: 30px;text-align: left;font-size: 30px;float: left;width: 300px;'>_FPUse in search_</div>","title":dop,"value":enabled,"template":"<div style='font-size: 24px;margin: 4px;    border-radius: 5px;    padding: 5px;    color: #111;    background: rgb(232, 240, 254);'>$title &#9660;</div>","position":"html","playlist_url":"payd_egsenabled","menu":mn},
				    		
				    {"br":1,"before":"<span style='margin:30px 10px 0px 450px;'></span>","after":" ","title":"_FPSave_","template":tmpl_button,"playlist_url":"about:configsearch#save:sites:"+x[2],"logo_30x30":"","position":"html"},
				    {"br":0,"before":"<span style='margin:30px;'></span>","after":" ","playlist_url":"confirm","confirm":["about:configsearch"],"title":(gV(x,2)=="new"?"_FPYour search engines_":"_FPCancel_"),"description":"_FPOpen_ _FPYour search engines_?","template":tmpl_button,"logo_30x30":"","position":"html"}
				    ]};
					
			    	if(gV(x,2)!="new") {
			    		data.channels.push({"br":0,"before":"<span style='margin:30px;'></span>","playlist_url":"confirm","confirm":["about:configsearch#delsites:"+x[2]],"title":"_FPDelete_","description":"_FPDelete_?","template":tmpl_button,"logo_30x30":"","position":"html"});
			    	}
				
				return data;				//,"playlist_url":
			}
			else if(x[0]=="setdefault"){
				delete se.search;
				setVars("start",se); 
				se=getVars("start");
			}
			
			setVars("start",se);
			data.defaultSelect=oldselect;
			se=se.search;
		}
		else se=getVars("start").search;
		
		console.log(se);

		data["chan"+"nels"]=[];
		data["before"]=	"<div style='text-align:left;margin:3px 20px;'><b>Поисковая система по умолчанию </b><div style='text-align:left;font-size: 18px;'> Список формируется из вашей истории посещений сайтов с поисковыми формами и добавленных вручную</div></div>";
		data["align"]="left";
		var cX=0,cY=0;
		try{
		var typ="sites";
		for(var i=0;i<se[typ].length;i++) {
			var mn=[{"title":"Использовать по умолчанию","playlist_url":"about:configsearch#setDop:sites:"+i+":2"},
			        {"title":"Использовать дополнительно","playlist_url":"about:configsearch#setDop:sites:"+i+":1"},
			        {"title":"Отключить ","playlist_url":"about:configsearch#setDop:sites:"+i+":0"},
			        {"title":"Изменить","playlist_url":"about:configsearch#edit:"+typ+":"+i},
		        		{"title":"Передвинуть вверх","playlist_url":"about:configsearch#move:"+typ+":up:"+i},
		        		{"title":"Передвинуть вниз","playlist_url":"about:configsearch#move:"+typ+":down:"+i}];
			if(se[typ][i]["dop"]==2) var dop="<span style='color:green;font-weight:bold;'>по умолчанию </span>";
			else if(se[typ][i]["dop"]) dop="дополнительно";
			else {
				dop="<span style='color:red;'>отключено</span>";
			}
			mn.push({"title":"Удалить","playlist_url":"about:configsearch#del"+typ+":"+i});
			data["chan"+"nels"].push({"logo_30x30":se[typ][i]["logo"],"position":"html","br":1,
				"title":se[typ][i]["title"],"playlist_url":"menu","menu":mn,
				"template":"<div style='text-align:left;margin:0px 30px;font-size:25px;float:left;width: 450px;   overflow: hidden;'><img src='$logo_30x30' onerror='this.style.visibility=\"hidden\";' style='height:20px;margin-top: 5px; margin-right: 5px;    float: left;' />"+
					"$title</div><div style='font-size:18px;margin-left:30px;float:left;width:150px;'>"+dop+"</div><div style='font-size:18px;margin-left:20px;float:left;width:60px;'>&nbsp;"+se[typ][i]["type"]+
					"</div><div style='font-size:16px;color:#f2ebb6;margin-left:30px;float:left;    padding-top: 4px;    width: 450px;    overflow: hidden;    height: 20px;'>"+se[typ][i]["url"]+"</div>",
				"description":tmpl_info.replace("info",se[typ][i]["url"]),"after":"<br>"});
			
		}
		
		data["chan"+"nels"].push({"logo_30x30":"none","before":"<div style='margin: 50px;'>","title":"Добавить поисковик","position":"html","br":1,"template":tmpl_button,"playlist_url":"about:configsearch#edit:sites:new"});
		data["chan"+"nels"].push({"logo_30x30":"none","title":"Сбросить настройки поисковых систем","position":"html","br":0,"playlist_url":"confirm","confirm":["about:configsearch#setdefault"],"after":"</div>","template":tmpl_button});
		
		data["chan"+"nels"][data["chan"+"nels"].length-1]["after"]+="<div style='font-size:18px;margin:30px;font-style: italic;'><span style='color:green;'>По умолчанию </span> - Это ваша поисковая система по умолчанию в адресной строке и на начальной странице.<br>"+
		"Дополнительно - поиск будет вестись также по этим сайтам Iframe - сайт ищет по нескольким вложенным в нем страницам (ифреймах) Site - одна страница с ответом на ваш запрос</div>";
		}catch(e){
			console.log(e);
			Main.popUp("Err listed searches:<br>"+e.message, 2000);
		}
	}
	else if(n.indexOf("about:addstartlink")==0){
		if(n=="about:addstartlinkok"){
			if(gV(pq.input,"sturl")=="") Main.inf("Ссылка не может быть пустой!",1800);
			else{
				if(gV(pq.input,"sttitle")=="") var title=gV(pq.input,"sturl").match(/(.*\/\/)?(.{0,20})(\?)?/)[2];
				else title=gV(pq.input,"sttitle");
				favarray={"title":title,"playlist_url":pq.input["sturl"]};
				Main.ShowMenuPlay("cmdToStart");
				return gotoStart();
			}
		}
		var data={"title":"Добавить ссылку","channels":[]};
		data.channels.push({"title":"Заголовок(не обязательно)"+(gV(pq.input,"sttitle")!=""?":"+gV(pq.input,"sttitle"):""),"value":gV(pq.input,"sttitle"),"playlist_url":"payd_sttitle","search_on":"Введите заголовок","logo_30x30":""});
		data.channels.push({"title":"URL ссылки"+(gV(pq.input,"sturl")!=""?":"+gV(pq.input,"sturl"):""),"value":gV(pq.input,"sturl"),"playlist_url":"payd_sturl","search_on":"Введите URL ссылки","logo_30x30":"","presearch":"http://omnibox.spiderxml.com/?type=all"});
		
		data.channels.push({"title":"Добавить","playlist_url":"about:addstartlinkok","logo_30x30":""});
		

		data["icon"]="none";
		data["typeList"]="list";
		data["navigate"]="Добавить новый сайт в Стартовое меню";
	}
	else if(n=="about:favorites"){
		s=Main.readFile("bookmarks");
		var dopch=[];
		if(s!=""){
			var sd=JsonParse(s);
			if(sd!=null) {
				dopch=sd;
			}
		}
		var data={"playlist_name":"_FPZakladki_","channels":[]};
		for(var i=0;i<dopch.length;i++) {
			if(typeof dopch[i]["logo_30x30"] !="undefined") var logo=dopch[i]["logo_30x30"];
			else logo="http://staticdata.appfxml.com/staticfiles/fimg/zakl.png";
			data.channels.push({"title":dopch[i]["title"],"playlist_url":dopch[i]["playlist_url"],"logo_30x30":_img(logo)});
		}
		data.channels.push({"title":"Добавить папку","playlist_url":"bookmarksadd","logo_30x30":""+_img("_ST_plus.png")});
	
		if(Main.readFile("zakladki.xml")!="") data.channels.push({"title":Main.GL["zakladki.xml"],"playlist_url":"zakladki.xml","logo_30x30":""+_img("http://staticdata.appfxml.com/staticfiles/fimg/zakl.png")});
		if(Main.readFile("zakladkiSerials.xml")!="") data.channels.push({"title":Main.GL["zakladkiSerials.xml"],"playlist_url":"zakladkiSerials.xml","logo_30x30":""+_img("http://staticdata.appfxml.com/staticfiles/fimg/zakl.png")});
		if(Main.readFile("zakladkiFilms.xml")!="") data.channels.push({"title":Main.GL["zakladkiFilms.xml"],"playlist_url":"zakladkiFilms.xml","logo_30x30":""+_img("http://staticdata.appfxml.com/staticfiles/fimg/zakl.png")});
		if(Main.readFile("zakladkiIPTV.xml")!="") data.channels.push({"title":Main.GL["zakladkiIPTV.xml"],"playlist_url":"zakladkiIPTV.xml","logo_30x30":""+_img("http://staticdata.appfxml.com/staticfiles/fimg/zakl.png")});	
		data.channels.push({"title":"_FPMy_ _FPVneshnie_ _FPzakladki_ "+(user==null?"(Необходимо войти в аккаунт)":"("+user["login"])+")","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=list","logo_30x30":""+_img("http://staticdata.appfxml.com/staticfiles/fimg/zakl.png")});	
	
		data.channels.push({"logo_30x30":_img("_ST_history.png"),"title":"История поисков","playlist_url":"about:histsearch","description":""});
		data.channels.push({"logo_30x30":_img("_ST_history.png"),"title":"История вводов URL","playlist_url":"about:histurl","description":""});
		data.channels.push({"logo_30x30":_img("_ST_history.png"),"title":"_FPIstoriya_ ("+Main.readFile("history").length+"bytes)","playlist_url":"about:history","description":"История последних просмотров и посещений на этом устройстве"});
		data.channels.push({"logo_30x30":_img("_ST_history.png"),"onclick":"autouserexport()","title":"История посещений моих устройств "+(user==null?"(Необходимо войти в аккаунт)":"("+user["login"])+")","playlist_url":"http://cloudflare.appfxml.com/browseraccount/?do=history"});
	
		
		
		data.channels.push({"title":"Кеш / Сохраненные страницы ("+Main.readFile("prev_cache").length+"bytes)","playlist_url":"about:cache","logo_30x30":_img("_ST_fcache.png"),"description":"В кеш сохраняются страницы открытые со стартового меню или внутренних/внешних закладок. Эти страницы хранятся локально на вашем устройстве"});
	
	}
	else if(n.indexOf("about:histsearch")==0){
		data={"playlist_name":"История поисков","channels":[]};
		
		for(var a in enteresObj){
			var el=enteresObj[a];
			if(!el["n"].match(/[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)?/gi))
			data.channels.push({"title":el["n"],"playlist_url":"http://spiderxml.com/search?search="+el["n"],"logo_30x30":_img("_ST_history.png"),
					"description":"Нажмите для поиска в Spider"});
		}
		
	}
	else if(n.indexOf("about:histurl")==0){
		data={"playlist_name":"История ввода адресов","channels":[]};
		var x=Main.readFile("enteres").split("|");
		
		for(var a in enteresObj){
			var el=enteresObj[a];
			if(el["n"].match(/[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)?/gi))
				data.channels.push({"title":el["n"],"playlist_url":el["n"],"logo_30x30":_img("_ST_history.png"),
					"description":"Нажмите для перехода по адресу<br>"+el["n"]});
		}
		
	}
	else if(n.indexOf("about:cache")==0){
		data={"title":"Кеш","channels":[]};
		var x=JsonParse(Main.readFile("prev_cache"));
		if(n=="about:cache"){
			for(var a in x){
				var el=x[a];
				data.channels.push({"title":el["settitle"],"playlist_url":"about:cache://"+a,"logo_30x30":el["setimg"],
					"description":"Дата помещения в кеш: "+dt(el["setcache"],true)+"<br>Размер: "+JsonSerialize(el).length+"bytes"});
			}
		}
		else {
			data=x[n.substr(14)];
		}
	}
	else if(n=="about:history") {
		s=Main.readFile("history");
	    data=JsonParse(s);
		var d=[];
		if(data==null) {
			d.push({"title":"_FPZdesPusto_"});
		}
		else for(var i=0;i<data.length;i++){
			var dpu=null;
			if(typeof data[i]["ch"]=="object"){
				var ch=data[i]["ch"];
				ch["menu"]=[{"title":"Страница "+data[i]["title"],"playlist_url":data[i]["xml_url"],"logo_30x30":data[i]["icon"]}];
				var mtc=data[i]["ch"]["stream_url"].match(/\/\/(.*?)\//);
				if(mtc!=null) dpu=mtc[1];				
				ch["display_title"]=ch["title"]+" / "+data[i]["title"];
			}
			else{
				ch={"display_title":data[i]["title"],"playlist_url":data[i]["xml_url"],"logo_30x30":data[i]["icon"]};
			}
			if(dpu==null){
				var mtc=data[i]["xml_url"].match(/\/\/(.*?)\//);
				if(mtc!=null) dpu=mtc[1];	
			}
			if(dpu!=null) dpu="<div style='float:right;margin-right: "+css_w(27)+"px;'>"+dpu+"</div>";
			else dpu="";
			ch["display_title"]=dt(data[i]["time"]+(parseInt(Main.GL["JTVRegion"])+T.offset/60)*3600,1,0,1,1)+dpu+
				" <span style='white-space:normal;'>"+ch["display_title"]+"</span>";
			
			ch["title"]=data[i]["title"];
			ch["description"]="";
			d.push(ch);
		}	
		data={"options":"hidedescription","cacheinfo":"nocache","playlist_name":"_FPIstoriya_","channels":d};
	
	}
	if(n=="getconfig"){
		var def={"config":{"best":3,"order":startL},"fav":[]};
		var ch=JsonParse(Main.readFile("glstart"));
				
		if(ch==null) {
			ch=def;
		}
		if(typeof ch["config"]=="undefined"||ch.config==null)  ch["config"]=def["config"];
		if(typeof ch["config"]["order"]=="undefined")  ch["config"]["order"]=def["config"]["order"];
		if(typeof ch["fav"]=="undefined")  ch["fav"]=def["fav"];
		if(typeof ch["search"]=="undefined"){
			ch["search"]={"sites":[]};
			ch["search"]["sites"].push({"logo":"http://p.lnka.ru/icons/youtube.png","type":"site","title":"YouTube","dop":2,"url":"http://p.lnka.ru/http://youtube.com/?id=search&search=%s"});
			ch["search"]["sites"].push({"logo":"http://fxmlparsers.in.net/icons/play.png","type":"site","title":"VideoCDN.tv","dop":2,"url":"http://fxmlparsers.in.net/http://videocdn.tv/?id=search&search=%s"});
		
		}
		if(typeof ch["search"]["system"] !="undefined"){
			for(var i=0;i<ch["search"]["system"].length;i++) {
				el=ch["search"]["system"][i];
				if(el!=null){
					el["type"]="iframe";
					ch["search"]["sites"].push(el);	
				}
			}
			delete ch["search"]["system"];
		}
		if(typeof ch["search"]["ds"] !="undefined" && typeof ch["search"]["sites"][ch["search"]["ds"]]!="undefined"){
			ch["search"]["sites"][ch["search"]["ds"]]["dop"]=2;
			delete ch["search"]["ds"];
		}
		for(var i=0;i<ch["search"]["sites"].length;i++) {
			if(ch["search"]["sites"][i]==null) {
				ch["search"]["sites"].splice(i,1);
				i--;
			}
			else if(typeof ch["search"]["sites"][i]["type"]=="undefined") ch["search"]["sites"][i]["type"]="site";
		}
		console.log(ch);
		return ch;
	}
	if(n=="start"||n=="about:blank"){
		var ch=getVars("getconfig");
		ch.service=[];
		if(Main.build>=5.5) ch.service.push({"source":"service","title":"Local Files & Plugins","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"http://remotefo.rk/treeview?host=remotefo.rk/","description":"http://127.0.0.1/treeview"});
		else if(Main.build>=5.1) ch.service.push({"source":"service","title":"Ace stream torrent plugins","logo_30x30":"_ST_ace_stream.png","playlist_url":"http://remotefo.rk/treeview?pluginacetorrentplay/.xml&host=remotefo.rk/","description":"forkplayer://pluginacetorrentplay/"});
		if(gV(Main.GL,"acestream")!=""||gV(Main.GL,"aceactive")) ch.service.push({"source":"service","title":"Ace stream torrent","logo_30x30":"_ST_ace_stream.png","local":2,"mb_parser":"http://ACE_IP:6878/webui/api/service?method=get_version&format=jsonp&callback=mycallback","menu_url":"1080|remotefork|rfs","playlist_url":"http://p.lnka.ru/torrentsites/?as=md5mbhash","description":"http://p.lnka.ru/torrentsites/"});
		if(Main.GL["remote"]>0) {
			ch.service.push({"source":"service","title":"RemoteFork DLNA & Plugins","logo_30x30":"_ST_dlna.png","playlist_url":"forkdlna","description":"forkplayer://RemoteFork/"});
			ch.service.push({"source":"service","title":"Home media server","tvg-shift":"1","logo_30x30":"_ST_hms.png","playlist_url":"hms","description":"forkplayer://HMS/"});
		}
		if(is_tizen) ch.service.push({"source":"service","title":"USB","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"usb://","description":"forkplayer://USB/"});
		else if(platform=="sams") {
			ch.service.push({"source":"service","title":"USB<br>_FPPamyatTv_","tvg-shift":"1","logo_30x30":"_ST_usb.png","playlist_url":"usb://","description":"forkplayer://USB/"});
			ch.service.push({"source":"service","title":"ForkStore<br> App Market","tvg-shift":"1","logo_30x30":"_ST_fstore.png","playlist_url":"http://obovse.ru/smarttv/wlist.php","description":"http://forkplayer.tv/forkstore"});
			
		}
		ch.service=delDupl(ch.fav,ch.service);

		
		if(typeof ch["hidetop"]=="object"){
			for(var i=0;i<ch.service.length;i++) if(ch.hidetop[gV(ch.service[i],"playlist_url")+""+gV(ch.service[i],"stream_url")]) {					
				ch.service.splice(i,1);
				i--;
			}
		}
		//if(platform=="tizen") ch.service.push({"source":"service","title":"ForkStore<br> App Market","tvg-shift":"1","logo_30x30":"_ST_fstore.png","playlist_url":"http://obovse.ru/smarttv/wlist.php?id=apps","description":"http://forkplayer.tv/forkstore"});
		
		ch.omnibox=[];
		var k=getDefaultSE();
		if(!k.allse.length){
			var ot="_FPEnter_ URL _FPor Add search engine in settings_";
			var logo="none";
		}
		else if(k.allse.length==1){
			ot="_FPEnter URL or search on_ "+k.allse[0]+" _FPor Add search engine in settings_";
			logo=k["logo"];
		}
		else {
			logo="";//k["logo"];
			ot="_FPEnter URL or search on_ "+k.allse.join(", ")+"";
		}
		ch.omnibox.push({"source":"spider","title":ot,"position":"fulleditline","value":"","search_on":"_FPEnter search query or URL_:","logo_30x30":logo,"playlist_url":"searchEngines","presearch":"http://omnibox.spiderxml.com/?type=all"});
	
		ch.spider=[];
		ch.spider.push({"source":"spider","title":"_FPAdd a search engine_","position":"html","template":tmpl_box2,"logo_30x30":_img("_ST_auto_fix.png"),"playlist_url":"about:configsearch#edit:sites:new"});
		ch.spider.push({"source":"spider","title":"_FPRecover my account data_","position":"html","logo_30x30":"_ST_search.png","playlist_url":"http://cloudflare.appfxml.com/browseraccount/","template":tmpl_box3});
		ch.spider.push({"source":"spider","title":"_FPMy bookmarks and history_","position":"html","logo_30x30":_img("_ST_1px.png"),"playlist_url":"about:favorites","template":tmpl_box3});
		ch.spider.push({"source":"spider","title":"_FPVisit third party site_ spiderxml","position":"html","logo_30x30":"_ST_search.png","playlist_url":"http://spiderxml.com/","template":tmpl_box3});
		
		ch.spider.push({"source":"spider","title":"_FPVideo site_ FXML PARSERS","position":"html","logo_30x30":"http://fxmlparsers.in.net/icons/movicon.png","playlist_url":"http://fxmlparsers.in.net/","template":tmpl_box2});
		
		ch.spider.push({"source":"spider","title":"_FPGo to settings_","position":"html","logo_30x30":_img("_ST_1px.png"),"playlist_url":"about:settings","template":tmpl_box3});
		
		ch.spider.push({"source":"spider","title":"_FPHide_ _FPBeginner_","position":"html","playlist_url":"confirm","description":"_FPHide from the start page hints_ _FPBeginner_? _FPYou can turn it back on in the settings_","confirm":["about:settings#setconfig:setsearch:0"],"template":tmpl_box3});
	
		
		ch.top=getTop(ch);
		
		console.log(ch);
		
		ch.channels=[];
		$.each(ch["config"]["order"], function(i, val ) {
			var kk=0;
			$.each(ch[val], function(i2, val2 ) {
				if(val2!=null){
					val2["id"]=i2;
					if(i2==0){
						kk=0;
						val2["br"]=1;
						val2["before"]=gV(startT,val);
					}
					else {
						val2["br"]=0;
						kk++;
						val2["before"]="";
					}
					if(kk==9){
						val2["br"]=1;
						kk=0;
					}
					val2["source"]=val;
					ch.channels.push(val2);
				}
			});
			kk=0;
			if(val=="fav") {
				val2={"source":"addfav","title":"<b>_FPAdd shortcut_</b>","logo_30x30":_img("_ST_round_plus.png"),"playlist_url":"about:addstartlink"};
				if(ch.fav.length==0){
					kk=0;
					val2["br"]=1;
					val2["before"]=gV(startT,val);
				}
				else kk++;
				if(kk==9){
					val2["br"]=1;
					kk=0;
				}
				ch.channels.push(val2);
			}
		});
				
		ch.title="_FPDobroPozhalovat_";
		ch["icon"]="none";
		ch["align"]="left";
		ch["typeList"]="start";
		ch["css"]="#content{width: 95%;margin-left: 5%;} .description{visibility:hidden;}";
		ch["navigate"]="_FPStartovoeMenu_";
		for(var i=0;i<ch.channels.length;i++) {
			for(var j in ch.channels[i]) {if(gV(ch[i],j)=="undefined") ch.channels[i][j]="";}
		}
		console.log(ch);
		data= ch;
	}
	return data;
}


function OeInit(f,n){
	var b=Inset.create();
	b.init(n);
	return b;
}


function getFon(u){
	if(u=="") u=_img("_ST_fon/fon20.jpg");
	else if(u=="jpg"||u=="png"){
		u=addident("http://cloudflare.appfxml.com/browseraccount/?do=fon&ext="+u);						
	}
	return u;
}
var curPage=FXMLPage.create();//Object.create();

function wheel(c){
	return oInset[insetActive].wheel(c);
}

function capitalizeFirstLetter(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
}
function readSet(){
	Main.GL=JsonParse(Main.readFile("settings"));
	console.log(Main.readFile("settings"));
	if(Main.GL == null) {
		Main.defaulted=1;
		Main.setDefault();
	}
	for(var i in DS) if(gV(Main.GL,i)=="") Main.GL[i]=DS[i];
	zstorage=JsonParse(Main.readFile("storage"));
	if(zstorage==null) zstorage={};	
	uHelper.create("directnoheader").updateCurl();
}
readSet();
if((Main.readFileC("ts")=="1"||Main.readFile("ts")=="1"||uaJ=="mag")) {//||loader_platform=="lg_webos"
	var TS=1;
}
else {
	TS=0;
}


function cleanCh(ch){
	var obj={};
	for(var key in ch) {
		if(gV(ch,key)!=""&&key.toString().match(/^(title|logo|stream_url|playlist_url|search_on|parser|description)/)) {
			if(ch[key]!="") {
				obj["search_on"]="";																
				obj[key]=ch[key];
			}
		}
	}
	return obj;
}

function reverseString(str) {
    return str.toString().split("").reverse().join("");
}

function gP(k){
	if(gA()==null) return null;
	else if(k!=null) {
		if(gP()!=null) return gP()[k];
	}
	else return gA().page;
}
function gL(k){
	if(gA()==null) return null;
	else if(k!=null) {
		if(gL()!=null) return gL()[k];
	}
	else return gA().loadPage;
}
function gA(k){
	if(k!=null) {
		if(gA()!=null) return gA()[k];
	}
	else return oInset[insetActive];
}
function rgba(s){
	if(Main.GL["pr"]<=0||Main.GL['pr']==100||box_low2){
		try{
			var m=s.match(/\((.*),/)[1].split(",");
			return "#" + hex(m[0]) + hex(m[1]) + hex(m[2]);
		}
		catch(e){
			console.log(e);
		}
	}
	return s;
}
var hexDigits = new Array("0","1","2","3","4","5","6","7","8","9","a","b","c","d","e","f"); 

function hex(x) {
  return isNaN(x) ? "00" : hexDigits[(x - x % 16) / 16] + hexDigits[x % 16];
 }
function onImgError(t,m){
	t.onerror=null;
	if(m==null||m=="err"){
		t.src=icoerr;
	}
	else if(m=="emptydoc"){
		t.src=_img("_ST_emptydoc.png");
	}
	else if(m=="ico_edit"){
		t.src=ico_edit;
	}
}

try{
	document.addEventListener ('visibilitychange', function() {
	    if (document.hidden){
	    	console.log("visible off");
	    }	      
	    else{
	    	console.log("visible on");
	    	uHelper.create("direct").updateCurl();
	    	updateRemote();	
	    	updateWeather();	    	
	    }
	        
	}, true);
	window.addEventListener("resize", function(event) {
	    getwh();
	})
}
catch(e){
	console.log(e);
}

addHandler(window, 'DOMMouseScroll', wheel);
addHandler(window, 'mousewheel', wheel, {passive: false});
